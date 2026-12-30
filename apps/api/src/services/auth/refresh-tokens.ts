import { type Tx } from '@clinks/db/scope';
import { hashSecret, randomToken, uuid } from '../../crypto.ts';
import type { Caller, Services } from '../context.ts';
import { type deviceSessions, lockSessionFamily } from './device-sessions.ts';
import { sessionTenant } from './session-tenants.ts';

const refreshTokenLifetime = 30 * 24 * 60 * 60_000;
/** Two tabs may refresh with the same cookie at once; a reuse this soon is not treated as theft. */
const reuseGrace = 30_000;

type RefreshServices = Pick<Services, 'db' | 'now'> & Pick<ReturnType<typeof deviceSessions>, 'revokeFamily'>;
export async function rotateRefreshToken(
	{ db, now, revokeFamily }: RefreshServices,
	refreshToken: string,
	caller: Caller,
) {
	return db.transaction().execute(async (tx) => {
		const initial = await tx
			.selectFrom('auth.refreshTokens')
			.select(['id', 'familyId', 'userId'])
			.where('tokenHash', '=', hashSecret(refreshToken))
			.executeTakeFirst();
		if (!initial) return { status: 'invalid' as const };
		// A password reset/change takes the credential write lock before revoking device sessions.
		await tx
			.selectFrom('auth.credentials')
			.select('userId')
			.where('userId', '=', initial.userId)
			.forShare()
			.executeTakeFirstOrThrow();
		await lockSessionFamily(tx, initial.familyId);
		const row = await tx
			.selectFrom('auth.refreshTokens')
			.selectAll()
			.where('id', '=', initial.id)
			.forUpdate()
			.executeTakeFirst();

		const current = now();
		if (!row || row.revokedAt || row.expiresAt <= current) return { status: 'invalid' as const };
		if (row.replacedAt) {
			if (current.getTime() - row.replacedAt.getTime() > reuseGrace) {
				await revokeFamily(row.userId, row.familyId, tx);
				return { status: 'theft' as const };
			}
			return { status: 'grace' as const };
		}
		const replaced = await tx
			.updateTable('auth.refreshTokens')
			.set({ replacedAt: current })
			.where('id', '=', row.id)
			.where('replacedAt', 'is', null)
			.where('revokedAt', 'is', null)
			.executeTakeFirst();
		if (replaced.numUpdatedRows === 0n) return { status: 'invalid' as const };

		const member = await sessionTenant(tx, row.userId, row.tenantId);
		const tenantId = member?.tenantId ?? null;
		const next = await storeRefreshToken(tx, { familyId: row.familyId, userId: row.userId, tenantId, caller }, current);
		return { status: 'ok' as const, userId: row.userId, member, familyId: row.familyId, refreshToken: next };
	});
}

export async function storeRefreshToken(
	tx: Tx,
	input: { familyId: string; userId: string; tenantId: string | null; caller: Caller },

	now: Date,
) {
	const token = randomToken();
	await tx
		.insertInto('auth.refreshTokens')
		.values({
			id: uuid(),
			familyId: input.familyId,
			userId: input.userId,
			tenantId: input.tenantId,
			tokenHash: hashSecret(token),
			device: input.caller.device,
			ip: input.caller.ip,
			expiresAt: new Date(now.getTime() + refreshTokenLifetime),
			replacedAt: null,
			revokedAt: null,
		})
		.execute();
	return token;
}
