import { SignJWT, importPKCS8 } from 'jose';
import { sql } from 'kysely';
import { z } from 'zod';
import type { PushRegistration } from '@clinks/contracts/auth';
import type { AccessClaims } from '../tokens.ts';
import type { Services, Caller } from './context.ts';
import { hashSecret } from '../crypto.ts';
import { forbidden } from '../errors.ts';
import { pickLocale, translate } from '../i18n.ts';
import { enforceRateLimit } from '../rate-limit.ts';
import { audit } from './audit.ts';

export async function pushState(services: Services, claims: AccessClaims) {
	const row = await services.db
		.selectFrom('auth.pushDevices')
		.select(['login', 'activity'])
		.where('familyId', '=', claims.sid)
		.where('userId', '=', claims.sub)
		.executeTakeFirst();
	return {
		available: !!services.config.FCM_SERVICE_ACCOUNT,
		login: row?.login ?? false,
		activity: row?.activity ?? false,
	};
}

export async function registerPush(services: Services, claims: AccessClaims, input: PushRegistration, caller: Caller) {
	await enforceRateLimit(services.limiter, 'push:' + claims.sub, 30);
	const { token, login, activity } = input;
	if ((login || activity) && (!token || !services.config.FCM_SERVICE_ACCOUNT)) throw forbidden();
	const familyId = claims.sid,
		userId = claims.sub;
	await services.db.transaction().execute(async (tx) => {
		if (!token || !(login || activity)) {
			await tx.deleteFrom('auth.pushDevices').where('familyId', '=', familyId).where('userId', '=', userId).execute();
		} else {
			const tokenHash = hashSecret(token);
			// Only a transfer to another session must cascade to the previous owner's queue.
			await tx
				.deleteFrom('auth.pushDevices')
				.where('tokenHash', '=', tokenHash)
				.where('familyId', '!=', familyId)
				.execute();
			const preferences = {
				login,
				activity,
				tokenHash,
				locale: caller.locale,
				sealedToken: await services.secrets.seal(token, 'push:' + familyId),
			};
			await tx
				.insertInto('auth.pushDevices')
				.values({ familyId, userId, ...preferences })
				.onConflict((oc) =>
					oc
						.column('familyId')
						.doUpdateSet(preferences)
						.where(sql<boolean>`push_devices.user_id=${userId}`),
				)
				.execute();
			if (!login || !activity) {
				await tx
					.deleteFrom('auth.pushQueue')
					.where('familyId', '=', familyId)
					.where('requestId', login ? 'is' : 'is not', null)
					.execute();
			}
		}
		await audit(tx, { action: 'auth.push_changed', actorId: userId, target: familyId }, caller);
	});
}

const endpoint = 'https://oauth2.googleapis.com/token';
const serviceAccount = z.object({
	client_email: z.email(),
	project_id: z.string().regex(/^[a-z0-9-]+$/),
	private_key: z.string(),
});
const bearer = z.object({ access_token: z.string(), expires_in: z.number() });

type Deliver = (token: string, body: string, ttl: number) => Promise<'sent' | 'expired'>;

function firebase(raw: string): Deliver {
	const account = serviceAccount.parse(JSON.parse(raw));
	let access = '',
		expires = 0;
	let pending: Promise<void> | undefined;
	async function authorize() {
		const key = await importPKCS8(account.private_key, 'RS256');
		const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/firebase.messaging' })
			.setProtectedHeader({ alg: 'RS256' })
			.setIssuer(account.client_email)
			.setAudience(endpoint)
			.setIssuedAt()
			.setExpirationTime('55m')
			.sign(key);
		const response = await fetch(endpoint, {
			method: 'POST',
			signal: AbortSignal.timeout(5000),
			body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
		});
		if (!response.ok) throw new Error('oauth');
		const credentials = bearer.parse(await response.json());
		access = credentials.access_token;
		expires = Date.now() + (credentials.expires_in - 60) * 1000;
	}
	return async (token, body, ttl) => {
		if (Date.now() >= expires) await (pending ??= authorize().finally(() => (pending = undefined)));
		const message = {
			token,
			notification: { title: 'CLinks', body },
			android: { ttl: ttl + 's', priority: 'HIGH' },
			apns: { headers: { 'apns-expiration': String(Math.floor(Date.now() / 1000) + ttl) } },
		};
		const response = await fetch('https://fcm.googleapis.com/v1/projects/' + account.project_id + '/messages:send', {
			method: 'POST',
			headers: { authorization: 'Bearer ' + access, 'content-type': 'application/json' },
			signal: AbortSignal.timeout(5000),
			body: JSON.stringify({ message }),
		});
		if (response.status === 404 && (await response.text()).includes('UNREGISTERED')) return 'expired';
		if (response.status === 401) expires = 0;
		if (!response.ok) throw new Error('push');
		return 'sent';
	};
}

export async function sendPushBatch(services: Pick<Services, 'db' | 'secrets' | 'now'>, deliver: Deliver) {
	const { db, now } = services;
	const time = now();
	await db.deleteFrom('auth.pushQueue').where('expiresAt', '<=', time).execute();
	// Lease atomically across instances. A network failure leaves the job for a retry.
	const { rows } = await sql<{
		id: string;
	}>`UPDATE auth.push_queue SET next_at=${time}::timestamptz+interval '20 seconds'
 WHERE id IN (SELECT id FROM auth.push_queue WHERE next_at<=${time} ORDER BY next_at LIMIT 12 FOR UPDATE SKIP LOCKED) RETURNING id`.execute(
		db,
	);
	await Promise.all(
		rows.map(async ({ id }) => {
			const row = await db
				.selectFrom('auth.pushQueue as q')
				.innerJoin('auth.pushDevices as d', 'q.familyId', 'd.familyId')
				.innerJoin('auth.refreshTokens as r', 'r.familyId', 'q.familyId')
				.leftJoin('auth.phoneRequests as p', 'p.id', 'q.requestId')
				.leftJoin('auth.oneTimeTokens as t', 't.id', 'p.id')
				.select(['q.requestId', 'q.expiresAt', 'd.sealedToken', 'd.familyId', 'd.locale', 'd.tokenHash'])
				.where('q.id', '=', id)
				.whereRef('r.userId', '=', 'd.userId')
				.where('r.revokedAt', 'is', null)
				.where('r.replacedAt', 'is', null)
				.where('r.expiresAt', '>', time)
				.where((eb) =>
					eb.or([
						eb.and([eb('q.requestId', 'is', null), eb('d.activity', '=', true)]),
						eb.and([
							eb('d.login', '=', true),
							eb('p.state', '=', 'pending'),
							eb('t.usedAt', 'is', null),
							eb.exists(
								eb
									.selectFrom('auth.phoneDevices as a')
									.select('a.id')
									.whereRef('a.familyId', '=', 'd.familyId')
									.whereRef('a.userId', '=', 'd.userId')
									.where('a.revokedAt', 'is', null),
							),
						]),
					]),
				)
				.executeTakeFirst();
			if (row) {
				const ttl = Math.floor((row.expiresAt.getTime() - now().getTime()) / 1000);
				if (ttl > 0) {
					const token = await services.secrets.open(row.sealedToken, 'push:' + row.familyId);
					const body = translate(
						pickLocale(row.locale),
						row.requestId ? 'ui.mobile.push_request' : 'ui.mobile.push_update',
					);
					if ((await deliver(token, body, ttl)) === 'expired')
						await db
							.deleteFrom('auth.pushDevices')
							.where('familyId', '=', row.familyId)
							.where('tokenHash', '=', row.tokenHash)
							.execute();
				}
			}
			await db.deleteFrom('auth.pushQueue').where('id', '=', id).execute();
		}),
	);
}
export function startPush(services: Services) {
	if (!services.config.FCM_SERVICE_ACCOUNT) return;
	const deliver = firebase(services.config.FCM_SERVICE_ACCOUNT);
	const timer = setInterval(() => {
		void sendPushBatch(services, deliver).catch(() => console.error('{"event":"push.failed"}'));
	}, 3000);
	timer.unref();
	return timer;
}
