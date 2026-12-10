import { sql } from 'kysely';
import type { Tx } from '@clinks/db/scope';
import type { InvoiceSettings } from '@clinks/domain/invoicing';
import type { DeliveryMethod } from '@clinks/domain/invoices';
import type { ProductTranslationKey } from '@clinks/i18n-types';
import { toContactable } from '@clinks/domain/party-contactable';
import { blocksFromText } from '@clinks/mail-layout/layout';
import { ApiError } from '../errors.ts';
import { translate } from '../i18n.ts';
import type { Sender } from './mail-senders.ts';
import type { QueuedMail } from './outbox.ts';
import { loadPartyAggregate } from './party-loader.ts';

type Locale = 'de-CH' | 'en-US';

/** One mail for an invoice: the invoice itself, or a reminder with its own archived PDF. */
export interface Delivery {
	invoiceId: string;
	kind: 'invoice' | 'reminder';
	level: number | null;
	documentId: string;
	/** SHA-256 of the archived file; the worker refuses to attach a file that no longer matches. */
	sha256: string | null;
	to: string;
	method: DeliveryMethod;
}

/**
 * What the mails about one invoice need: names, dates, the recipient's postcode, the file names, and who answers:
 * the business sender, else «Antworten an» of the invoice settings, else the person who sends.
 */
export async function invoiceMailContext(
	tx: Tx,
	scope: { tenantId: string; userId: string },
	invoiceId: string,
	sender: Sender | null,
) {
	const invoice = await tx
		.selectFrom('invoices')
		.select(['number', 'dueDate', 'partyId'])
		.where('id', '=', invoiceId)
		.executeTakeFirst();
	if (!invoice) throw new ApiError(404, 'error.ws.not_found');
	const aggregate = invoice.partyId ? await loadPartyAggregate(tx, invoice.partyId) : null;
	const billing = aggregate ? toContactable(aggregate, 'billing') : null;
	const tenant = await tx
		.selectFrom('tenants')
		.select(['name', 'locale', 'invoiceSettings'])
		.where('id', '=', scope.tenantId)
		.executeTakeFirstOrThrow();
	const person = await tx.selectFrom('users').select('email').where('id', '=', scope.userId).executeTakeFirst();
	const documents = await tx
		.selectFrom('documents')
		.select(['id', 'name'])
		.where((eb) => sql<boolean>`${eb.ref('targets')} @> ${JSON.stringify([{ kind: 'invoice', id: invoiceId }])}::jsonb`)
		.execute();
	const files = new Map(documents.map((doc) => [String(doc.id), String(doc.name)]));
	const number = String(invoice.number);
	return {
		locale: (tenant.locale === 'en-US' ? 'en-US' : 'de-CH') as Locale,
		tenantName: tenant.name,
		number,
		dueDate: String(invoice.dueDate),
		partyId: invoice.partyId ? String(invoice.partyId) : null,
		postcode: billing?.address?.zip.trim() ?? '',
		sender,
		replyTo: sender
			? (sender.replyTo ?? sender.address)
			: (tenant.invoiceSettings as InvoiceSettings).replyTo || person?.email || undefined,
		fileName: (documentId: string) => files.get(documentId) ?? `${number}.pdf`,
	};
}

export type InvoiceMailContext = Awaited<ReturnType<typeof invoiceMailContext>>;

/**
 * The mail for an invoice or reminder. With a secure link it names no amount and no service, only who sent it and
 * the invoice number; with an attachment it carries the archived PDF.
 */
export function invoiceMail(
	context: InvoiceMailContext,
	delivery: Delivery,
	link: { url: string; expiresAt: Date } | null,
): QueuedMail {
	const t = (key: ProductTranslationKey, params?: { [name: string]: string | number }) =>
		translate(context.locale, key, params);
	const params = {
		tenant: context.tenantName,
		number: context.number,
		level: delivery.level ?? 0,
		due: formatDate(context.dueDate, context.locale),
	};
	const invoice = delivery.kind === 'invoice';
	const text = link
		? t('mail.invoice.body_link', {
				...params,
				link: link.url,
				expires: formatDate(link.expiresAt.toISOString().slice(0, 10), context.locale),
			})
		: t(invoice ? 'mail.invoice.body_attachment' : 'mail.invoice.reminder_body', params);
	return {
		kind: invoice ? 'invoice' : 'reminder',
		to: delivery.to,
		subject: t(invoice ? 'mail.invoice.subject' : 'mail.invoice.reminder_subject', params),
		content: { blocks: blocksFromText(text, link ? t('mail.invoice.open_link') : undefined) },
		sender: context.sender,
		replyTo: context.replyTo,
		partyId: context.partyId,
		attachments: link
			? []
			: [
					{
						documentId: delivery.documentId,
						filename: context.fileName(delivery.documentId),
						contentType: 'application/pdf',
						sha256: delivery.sha256 ?? undefined,
					},
				],
	};
}

/** A calendar date as the recipient reads it: 31.12.2026 or 12/31/2026. */
function formatDate(date: string, locale: Locale) {
	const [year, month, day] = date.split('-');
	return locale === 'en-US' ? `${month}/${day}/${year}` : `${day}.${month}.${year}`;
}
