import type { Db } from '@clinks/db/client';

export async function pruneExpiredTokens(db: Db, now: Date): Promise<{ refreshTokens: number; oneTimeTokens: number }> {
	await db.deleteFrom('auth.phoneLinks').where('expiresAt', '<=', now).execute();
	await db.deleteFrom('auth.pushQueue').where('expiresAt', '<=', now).execute();
	await db
		.deleteFrom('auth.pushDevices')
		.where((eb) =>
			eb.not(
				eb.exists(
					eb
						.selectFrom('auth.refreshTokens as r')
						.select('r.id')
						.whereRef('r.familyId', '=', 'auth.pushDevices.familyId')
						.where('r.revokedAt', 'is', null)
						.where('r.replacedAt', 'is', null)
						.where('r.expiresAt', '>', now),
				),
			),
		)
		.execute();
	await db
		.updateTable('auth.phoneDevices')
		.set({ revokedAt: now })
		.where('revokedAt', 'is', null)
		.where((eb) =>
			eb.not(
				eb.exists(
					eb
						.selectFrom('auth.refreshTokens as r')
						.select('r.id')
						.whereRef('r.familyId', '=', 'auth.phoneDevices.familyId')
						.where('r.revokedAt', 'is', null)
						.where('r.replacedAt', 'is', null)
						.where('r.expiresAt', '>', now),
				),
			),
		)
		.execute();
	const [refresh, oneTime] = await Promise.all([
		db.deleteFrom('auth.refreshTokens').where('expiresAt', '<=', now).executeTakeFirst(),
		db.deleteFrom('auth.oneTimeTokens').where('expiresAt', '<=', now).executeTakeFirst(),
	]);
	return { refreshTokens: Number(refresh.numDeletedRows), oneTimeTokens: Number(oneTime.numDeletedRows) };
}
