import { type Tx } from '@clinks/db/scope';
import { isPermanentFailure, mailResponseCode } from '../ports/mail.ts';
import { settle } from './settlement.ts';
import { ArchiveMismatch } from './attachments.ts';
/** Minutes to wait before the 2nd, 3rd … attempt; after the last one the mail is marked failed. */
const backoffMinutes = [1, 5, 30, 120, 360];

export async function recordDelivery(tx: Tx, outboxId: string, attempts: number, now: Date) {
	await tx.updateTable('mailOutbox').set({ attempts, sentAt: now, error: null }).where('id', '=', outboxId).execute();
	await settle(tx, outboxId, 'sent', now);
}

/** Records the failure; a temporary one goes back into the queue after its backoff. */
export async function recordFailure(tx: Tx, outboxId: string, attempts: number, error: unknown, now: Date) {
	const final = isPermanentFailure(error) || error instanceof ArchiveMismatch || attempts > backoffMinutes.length;
	await tx
		.updateTable('mailOutbox')
		.set({ attempts, error: describe(error) })
		.where('id', '=', outboxId)
		.execute();
	if (final) return settle(tx, outboxId, 'failed', now);
	const dueAt = new Date(now.getTime() + backoffMinutes[attempts - 1] * 60_000);
	await tx.updateTable('auth.mailQueue').set({ dueAt, lockedUntil: null }).where('outboxId', '=', outboxId).execute();
}
function describe(error: unknown) {
	const code = mailResponseCode(error);
	const name = error instanceof Error ? error.name : 'Error';
	return typeof code === 'number' ? `${name} ${code}` : name;
}
