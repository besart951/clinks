import { type Tx } from '@clinks/db/scope';

export function lockCredentials(tx: Tx, userId: string) {
	return tx
		.selectFrom('auth.credentials')
		.selectAll()
		.where('userId', '=', userId)
		.forUpdate()
		.executeTakeFirstOrThrow();
}

export function invalidateChallenges(tx: Tx, userId: string, now: Date) {
	return tx
		.updateTable('auth.oneTimeTokens')
		.set({ usedAt: now })
		.where('userId', '=', userId)
		.where('purpose', 'in', ['verify_email', 'reset_password', 'two_factor'])
		.where('usedAt', 'is', null)
		.execute();
}
