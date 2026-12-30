import { lockCredentials } from './credentials.ts';
import type { DeviceSessionDto } from '@clinks/contracts/account/security';
import type { Db } from '@clinks/db/client';
import { type Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { unauthorized } from '../../errors.ts';
import { hashSecret } from '../../crypto.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Services } from '../context.ts';

type DeviceStore = Pick<Services, 'db' | 'now'>;

/** Use the rotation lock order before changing a phone or its login request. */
export async function lockDeviceAccount(tx: Tx, claims: AccessClaims, now: () => Date) {
	const credentials = await lockCredentials(tx, claims.sub);
	await lockSessionFamily(tx, claims.sid);
	const session = await activeSessions(tx, claims.sub, now())
		.select('expiresAt')
		.where('familyId', '=', claims.sid)
		.forShare()
		.executeTakeFirst();
	if (!session || session.expiresAt <= now()) throw unauthorized();
	return credentials;
}

function activeSessions(db: Db | Tx, userId: string, now: Date) {
	return db
		.selectFrom('auth.refreshTokens')
		.where('userId', '=', userId)
		.where('revokedAt', 'is', null)
		.where('replacedAt', 'is', null)
		.where('expiresAt', '>', now);
}

export function deviceSessions(services: DeviceStore) {
	async function isActive(claims: AccessClaims) {
		const row = await activeSessions(services.db, claims.sub, services.now())
			.select('id')
			.where('familyId', '=', claims.sid)
			.executeTakeFirst();
		return !!row;
	}
	async function list(claims: AccessClaims): Promise<DeviceSessionDto[]> {
		const rows = await activeSessions(services.db, claims.sub, services.now())
			.select(['familyId', 'device', 'ip', 'createdAt'])
			.orderBy('createdAt', 'desc')
			.execute();
		return rows.map((row) => ({
			id: row.familyId,
			device: row.device,
			ip: row.ip,
			lastActiveAt: row.createdAt.toISOString(),
			current: row.familyId === claims.sid,
		}));
	}

	async function revokeFamily(userId: string, familyId: string, tx?: Tx) {
		const revoke = async (inner: Tx) => {
			await lockSessionFamily(inner, familyId);
			await revokeDevices(inner, userId, services.now(), { only: familyId });
		};
		return tx ? revoke(tx) : services.db.transaction().execute(revoke);
	}
	async function revokeByToken(refreshToken: string) {
		const row = await services.db
			.selectFrom('auth.refreshTokens')
			.select(['userId', 'familyId'])
			.where('tokenHash', '=', hashSecret(refreshToken))
			.executeTakeFirst();
		if (row) await revokeFamily(row.userId, row.familyId);
	}

	/** A password change can keep the device that changed it signed in. */
	async function revokeAll(userId: string, except: string | null = null, tx?: Tx) {
		const revoke = (inner: Tx) => revokeDevices(inner, userId, services.now(), except ? { except } : null);
		return tx ? revoke(tx) : services.db.transaction().execute(revoke);
	}

	return { isActive, list, revokeByToken, revokeFamily, revokeAll };
}

async function revokeDevices(
	tx: Tx,
	userId: string,
	now: Date,
	families: { only: string } | { except: string } | null,
) {
	let push = tx.deleteFrom('auth.pushDevices').where('userId', '=', userId);
	let phones = tx
		.updateTable('auth.phoneDevices')
		.set({ revokedAt: now })
		.where('userId', '=', userId)
		.where('revokedAt', 'is', null);
	let refresh = tx
		.updateTable('auth.refreshTokens')
		.set({ revokedAt: now })
		.where('userId', '=', userId)
		.where('revokedAt', 'is', null);

	if (families) {
		const op = 'only' in families ? '=' : '!=';
		const id = 'only' in families ? families.only : families.except;
		push = push.where('familyId', op, id);
		phones = phones.where('familyId', op, id);
		refresh = refresh.where('familyId', op, id);
	}
	await push.execute();
	await phones.execute();
	await refresh.execute();
}

export async function lockSessionFamily(tx: Tx, familyId: string) {
	await sql`select pg_advisory_xact_lock(hashtext(${`session:${familyId}`}))`.execute(tx);
}
