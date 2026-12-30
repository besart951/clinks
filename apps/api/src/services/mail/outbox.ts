import type { Tx } from '@clinks/db/scope';
import { uuid } from '../../crypto.ts';
import { loadSuppressions } from './suppressions.ts';
import { outboxMessageId } from './addresses.ts';
import { type MailBrand, prepareMessage, type QueuedMail } from './message.ts';

/** Suppressed addresses remain in the delivery history without entering the worker queue. */
export interface Enqueued {
	id: string;
	suppressed: boolean;
}

/**
 * Writes the mail to the outbox in the caller's transaction, so it goes out exactly when the change that causes it
 * is saved. Mail to a contact is also filed under Mail › Gesendet at that contact, with its delivery. An address the
 * workspace may not write to any more (bounced or unsubscribed for newsletters) gets nothing: the row says
 * `suppressed`.
 */
export async function enqueueMail(tx: Tx, tenantId: string, mail: QueuedMail): Promise<Enqueued> {
	const { enqueue } = await openOutbox(tx, tenantId);
	return enqueue(mail);
}

/** Use a single workspace identity for the batch. The caller owns the transaction. */
export async function openOutbox(tx: Tx, tenantId: string) {
	const tenant = await tx
		.selectFrom('tenants')
		.select(['name', 'brandColor', 'address', 'locale'])
		.where('id', '=', tenantId)
		.executeTakeFirstOrThrow();

	async function enqueueAll<T>(
		items: readonly T[],
		compose: (item: T) => QueuedMail | Promise<QueuedMail>,
	): Promise<Enqueued[]> {
		const receipts: Enqueued[] = [];
		// Bound the rendered HTML and the number of SQL parameters even for large campaigns.
		const batchSize = 50;
		for (let start = 0; start < items.length; start += batchSize) {
			const batch = await Promise.all(items.slice(start, start + batchSize).map((item) => compose(item)));
			receipts.push(...(await writeBatch(tx, tenantId, tenant, batch)));
		}
		if (receipts.length)
			await tx
				.insertInto('auth.mailRetention')
				.values({ tenantId })
				.onConflict((conflict) => conflict.doNothing())
				.execute();
		return receipts;
	}

	async function enqueue(mail: QueuedMail): Promise<Enqueued> {
		const [receipt] = await enqueueAll([mail], (item) => item);
		return receipt;
	}
	return { tenant, enqueue, enqueueAll };
}

async function writeBatch(tx: Tx, tenantId: string, tenant: MailBrand, mails: readonly QueuedMail[]) {
	const blocked = await loadSuppressions(
		tx,
		mails.map((mail) => mail.to),
	);
	const deliveries = mails.map((mail) => {
		const id = uuid();
		const suppressed = blocked(mail.to, mail.kind);
		const status = suppressed ? ('suppressed' as const) : ('queued' as const);
		const row = { id, tenantId, ...prepareMessage(mail, tenant), messageId: outboxMessageId(id), status };
		const file = mail.file ?? (!!mail.partyId && mail.kind !== 'campaign');
		return {
			row,
			receipt: { id, suppressed },
			job: suppressed ? null : { outboxId: id, tenantId, dueAt: mail.dueAt },
			copy: file ? sentCopy(row, mail.sender?.address) : null,
		};
	});
	await tx
		.insertInto('mailOutbox')
		.values(deliveries.map((item) => item.row))
		.execute();
	const jobs = deliveries.flatMap((item) => item.job ?? []);
	if (jobs.length) await tx.insertInto('auth.mailQueue').values(jobs).execute();
	const copies = deliveries.flatMap((item) => item.copy ?? []);
	if (copies.length) await tx.insertInto('mails').values(copies).execute();
	return deliveries.map((item) => item.receipt);
}

type SentCopy = Pick<
	ReturnType<typeof prepareMessage>,
	'createdAt' | 'replyTo' | 'fromName' | 'recipient' | 'subject' | 'textBody' | 'partyId'
> & {
	tenantId: string;
	messageId: string;
	status: 'queued' | 'suppressed';
};

function sentCopy(mail: SentCopy, senderAddress?: string) {
	const now = mail.createdAt ?? new Date();
	return {
		id: uuid(),
		tenantId: mail.tenantId,
		folder: 'sent',
		sender: senderAddress ?? mail.replyTo ?? '',
		fromName: mail.fromName,
		recipients: JSON.stringify([mail.recipient]),
		subject: mail.subject,
		body: mail.textBody,
		sentAt: now,
		isRead: true,
		starred: false,
		partyId: mail.partyId,
		messageId: mail.messageId,
		delivery: mail.status,
		createdAt: now,
		updatedAt: now,
	};
}
