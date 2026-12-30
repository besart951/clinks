import type { InvoiceMailContext } from './invoice-recipient.ts';
import type { DeliveryMethod } from '@clinks/domain/invoices';
import type { ProductTranslationKey } from '@clinks/i18n-types';
import { blocksFromText } from '@clinks/mail-layout/layout';
import { translate } from '../../i18n.ts';
import type { QueuedMail } from '../mail/message.ts';

type Locale = 'de-CH' | 'en-US';

/** One mail for an invoice: the invoice itself, or a reminder with its own archived PDF. */
export type Delivery = ({ kind: 'invoice'; level: null } | { kind: 'reminder'; level: number }) & {
	invoiceId: string;
	documentId: string;
	/** SHA-256 of the archived file; the worker refuses to attach a file that no longer matches. */
	sha256: string | null;
	to: string;
	method: DeliveryMethod;
};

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
						filename: context.fileName,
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
