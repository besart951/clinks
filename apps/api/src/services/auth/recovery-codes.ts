import type { Tx } from '@clinks/db/scope';
import { hashSecret, sameBytes, recoveryCode, uuid } from '../../crypto.ts';

export function newRecoveryCodes() {
	const codes = Array.from({ length: 10 }, recoveryCode);
	return { codes, hashes: codes.map(hashSecret) };
}

export function storeRecoveryCodes(tx: Tx, userId: string, hashes: readonly Buffer[]) {
	return tx
		.insertInto('auth.recoveryCodes')
		.values(hashes.map((codeHash) => ({ id: uuid(), userId, codeHash, usedAt: null })))
		.execute();
}

export function hasRecoveryCodes(tx: Tx, userId: string) {
	return tx
		.selectFrom('auth.recoveryCodes')
		.select('id')
		.where('userId', '=', userId)
		.where('usedAt', 'is', null)
		.executeTakeFirst();
}

export async function spendRecoveryCode(tx: Tx, userId: string, code: string, now: Date) {
	const hash = hashSecret(code.toLowerCase());
	const recovery = await tx
		.selectFrom('auth.recoveryCodes')
		.select(['id', 'codeHash'])
		.where('userId', '=', userId)
		.where('usedAt', 'is', null)
		.execute();
	const match = recovery.find((row) => sameBytes(row.codeHash, hash));
	if (!match) return false;
	const spent = await tx
		.updateTable('auth.recoveryCodes')
		.set({ usedAt: now })
		.where('id', '=', match.id)
		.where('usedAt', 'is', null)
		.executeTakeFirst();
	return spent.numUpdatedRows === 1n;
}
