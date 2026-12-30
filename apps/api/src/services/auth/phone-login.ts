import { lockDeviceAccount } from './device-sessions.ts';
import type { Db } from '@clinks/db/client';
import type { Tx } from '@clinks/db/scope';
import type { AccessClaims } from '../../tokens.ts';
import type { Caller, Services } from '../context.ts';
import { hashSecret, randomToken, randomCode, sameBytes } from '../../crypto.ts';
import { ApiError, forbidden } from '../../errors.ts';
import { audit } from '../audit.ts';
import { enforceRateLimit } from '../../rate-limit.ts';
import { useUp } from './one-time.ts';
import type { SessionService } from './sessions.ts';
import { lockCredentials } from './credentials.ts';
import { completeSignIn } from './session-opening.ts';
import type { VerifyPhoneProof } from '../ports/phone.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'limiter'>;

export async function requestPhone(tx: Tx, userId: string, id: string, now: Date, label: string) {
	const number = randomCode().slice(-2),
		secret = randomToken(),
		nonce = randomToken();
	await tx
		.insertInto('auth.phoneRequests')
		.values({
			id,
			userId,
			nonce,
			label: label.slice(0, 140),
			numberHash: hashSecret(nonce + number),
			browserHash: hashSecret(secret),
			attempts: 0,
			state: 'pending',
			expiresAt: new Date(now.getTime() + 90000),
		})
		.execute();
	return { number, secret };
}

/** A fallback code can finish the browser login while the phone still shows a number. */
export function openPhoneRequests(db: Db | Tx, now: Date) {
	return db
		.selectFrom('auth.phoneRequests as p')
		.innerJoin('auth.oneTimeTokens as t', 't.id', 'p.id')
		.whereRef('p.userId', '=', 't.userId')
		.where('t.purpose', '=', 'two_factor')
		.where('t.usedAt', 'is', null)
		.where('t.expiresAt', '>', now)
		.where('p.expiresAt', '>', now);
}

export async function pollPhone(
	services: Dependencies,
	sessions: Pick<SessionService, 'openIn'>,
	input: { challengeId: string; secret: string },
	caller: Caller,
) {
	await enforceRateLimit(services.limiter, 'phone:poll:' + caller.ip, 300);
	const denied = { status: 'denied' as const };
	return services.db.transaction().execute(async (tx) => {
		const request = await openPhoneRequests(tx, services.now())
			.select(['p.userId', 'p.browserHash', 'p.expiresAt', 'p.state'])
			.where('p.id', '=', input.challengeId)
			.executeTakeFirst();
		if (
			!request ||
			!sameBytes(request.browserHash, hashSecret(input.secret)) ||
			request.expiresAt <= services.now() ||
			request.state === 'denied'
		)
			return denied;
		if (request.state === 'pending') return { status: 'pending' as const };
		await lockCredentials(tx, request.userId);
		if (request.expiresAt <= services.now() || !(await useUp(tx, input.challengeId, services.now()))) return denied;
		return completeSignIn(sessions, tx, request.userId, caller, true);
	});
}

export async function answerPhone(
	services: Dependencies & { verifyProof: VerifyPhoneProof },
	claims: AccessClaims,
	input: { nonce: string; proof: string; answer: string },
	caller: Caller,
) {
	const userId = claims.sub;
	await enforceRateLimit(services.limiter, 'phone:answer:' + userId, 20);
	const success = await services.db.transaction().execute(async (tx) => {
		await lockDeviceAccount(tx, claims, services.now);
		const device = await tx
			.selectFrom('auth.phoneDevices')
			.select(['publicKey', 'id'])
			.where('userId', '=', userId)
			.where('familyId', '=', claims.sid)
			.where('revokedAt', 'is', null)
			.forShare()
			.executeTakeFirst();
		if (!device) throw forbidden();
		await services.verifyProof(device.publicKey, input.proof, 'clinks.login.' + input.nonce + '.' + input.answer);
		const row = await openPhoneRequests(tx, services.now())
			.select(['p.id', 'p.attempts', 'p.numberHash', 'p.nonce', 'p.expiresAt', 't.expiresAt as tokenExpiry'])
			.where('p.nonce', '=', input.nonce)
			.where('p.userId', '=', userId)
			.where('p.state', '=', 'pending')
			.forUpdate()
			.executeTakeFirst();
		const current = services.now();
		if (!row || row.expiresAt <= current || row.tokenExpiry <= current) return false;
		const approved = sameBytes(row.numberHash, hashSecret(row.nonce + input.answer));
		const deny = input.answer === 'deny';
		const state = approved ? 'approved' : deny || row.attempts >= 2 ? 'denied' : 'pending';
		await tx
			.updateTable('auth.phoneRequests')
			.set({ state, attempts: row.attempts + 1 })
			.where('id', '=', row.id)
			.execute();
		if (state === 'denied') await useUp(tx, row.id, current);
		await audit(tx, { action: 'auth.phone_' + state, actorId: userId, target: device.id }, caller);
		return approved || deny;
	});
	if (!success) throw new ApiError(400, 'error.ws.invalid_code');
}
