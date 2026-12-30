import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import type { Tx } from '@clinks/db/scope';
import type { InvoiceSend } from '@clinks/domain/invoices';
import { uuid } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import { audit } from '../audit.ts';
import { issueLink, lifetimes } from '../auth/one-time.ts';
import type { Caller, Services, WithConfig } from '../context.ts';
import { enqueueMail } from '../mail/outbox.ts';
import { defaultSender } from '../mail/senders.ts';
import { type MemberScope } from '../permissions.ts';
import { invoiceMail, type Delivery } from './invoice-mail.ts';
import { invoiceMailContext } from './invoice-recipient.ts';
import { oneSend } from './invoice-queries.ts';
export type DeliverInvoice = (tx: Tx, scope: MemberScope, delivery: Delivery, caller: Caller) => Promise<InvoiceSend>;

export function invoiceDelivery(services: Pick<Services, 'now'> & WithConfig<'WEB_ORIGIN'>): DeliverInvoice {
	/** A secure link to the send's file; only its hash is stored. */
	async function linkUrl(tx: Tx, tenantId: string, invoiceSendId: string, now: Date) {
		const { token } = await issueLink(tx, { purpose: 'invoice_link', tenantId, invoiceSendId, now });
		return webLink(services.config.WEB_ORIGIN, publicRoutes.invoice(token));
	}

	/**
	 * Logs one mail and puts it in the outbox, in the caller's transaction: the log, the link and the mail exist
	 * together or not at all. The send log then shows the outbox's delivery state.
	 */
	return async function deliver(tx: Tx, scope: MemberScope, delivery: Delivery, caller: Caller): Promise<InvoiceSend> {
		const context = await invoiceMailContext(
			tx,
			scope,
			delivery.invoiceId,
			delivery.documentId,
			await defaultSender(tx, 'business'),
		);
		if (delivery.method === 'link' && !context.postcode) throw new ApiError(400, 'error.ws.invoice_link_no_postcode');
		const now = services.now();
		const id = uuid();
		const expiresAt = delivery.method === 'link' ? new Date(now.getTime() + lifetimes.invoice_link) : null;
		await tx
			.insertInto('invoiceSends')
			.values({
				id,
				tenantId: scope.tenantId,
				invoiceId: delivery.invoiceId,
				kind: delivery.kind,
				level: delivery.level,
				documentId: delivery.documentId,
				recipient: delivery.to,
				method: delivery.method,
				sentAt: now,
				sentBy: scope.userId,
				linkExpiresAt: expiresAt,
			})
			.execute();
		const link = expiresAt ? { url: await linkUrl(tx, scope.tenantId, id, now), expiresAt } : null;
		const { id: outboxId } = await enqueueMail(tx, scope.tenantId, invoiceMail(context, delivery, link));
		await tx.updateTable('invoiceSends').set({ outboxId }).where('id', '=', id).execute();
		await audit(
			tx,
			{
				action: delivery.kind === 'invoice' ? 'invoice.sent' : 'invoice.reminder_sent',
				actorId: scope.userId,
				tenantId: scope.tenantId,
				target: delivery.invoiceId,
				meta: { method: delivery.method, level: delivery.level },
			},
			caller,
		);

		return oneSend(tx, id);
	};
}
