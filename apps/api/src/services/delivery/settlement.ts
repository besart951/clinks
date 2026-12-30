import type { Tx } from '@clinks/db/scope';
import type { MailDelivery } from '@clinks/domain/mail';
import { refreshCampaignStats } from '../newsletter/campaign-stats.ts';
import { outboxMessageId } from '../mail/addresses.ts';
export function dequeue(tx: Tx, outboxId: string) {
	return tx.deleteFrom('auth.mailQueue').where('outboxId', '=', outboxId).execute();
}

/**
 * Where a mail ended up: on the outbox row, on the filed copy at the contact (which syncs to the apps), and out of
 * the queue. Bounces arrive later through the inbound mailbox and settle again.
 */
export async function settle(tx: Tx, outboxId: string, status: MailDelivery, now: Date) {
	const row = await tx
		.updateTable('mailOutbox')
		.set({ status })
		.where('id', '=', outboxId)
		.returning('campaignId')
		.executeTakeFirst();
	if (row) await tx.deleteFrom('auth.contractMail').where('outboxId', '=', outboxId).execute();
	if (row?.campaignId) await refreshCampaignStats(tx, row.campaignId, now);
	await tx
		.updateTable('mails')
		.set((eb) => ({ delivery: status, revision: eb('revision', '+', 1), updatedAt: now }))
		.where('messageId', '=', outboxMessageId(outboxId))
		.execute();
	await dequeue(tx, outboxId);
}
