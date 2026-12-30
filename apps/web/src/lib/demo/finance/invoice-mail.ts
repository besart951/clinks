import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import { newId, type InvoiceSendId, type MailId } from '@clinks/domain/ids';
import type { Invoice, InvoiceSend } from '@clinks/domain/invoices';
import { linkLifetimeDays } from '@clinks/domain/invoicing';
import type { MailMessage } from '@clinks/domain/mail';
import { toContactable } from '@clinks/domain/party-contactable';
import { bundleFor, interpolate, type Locale } from '@clinks/i18n-types/catalog';
import type { TableReader } from '../../data/database.ts';
import { stamp, type MockInvoiceSend } from '../../data/database.ts';
import { buildPartyAggregateFromCache } from '../../data/parties/aggregate.ts';
import { appendAudit, type RequestContext } from '../../data/repository.ts';
import { mockError } from '../repository.ts';
/** Logs one mail and files it under Mail › Gesendet; runs inside a request. */
export function recordDelivery(
	db: TableReader,
	context: RequestContext,
	invoice: Invoice,
	delivery: Pick<InvoiceSend, 'kind' | 'level' | 'documentId' | 'method'> & { to: string },
	actorId: NonNullable<ReturnType<RequestContext['actorId']>>,
): InvoiceSend {
	const tenant = db.table('tenants').find((row) => row.id === invoice.tenantId)!;
	const agg = buildPartyAggregateFromCache(db, invoice.tenantId, invoice.partyId);
	const billing = agg ? toContactable(agg, 'billing') : null;
	const user = db.table('users').find((row) => row.id === actorId);
	const sender = db
		.table('mailSenders')
		.find((row) => row.tenantId === invoice.tenantId && row.kind === 'business' && row.isDefault);
	if (delivery.method === 'link' && !billing?.address?.zip.trim())
		throw mockError(context, 'validation', 'error.ws.invoice_link_no_postcode');
	const now = new Date();
	const token = delivery.method === 'link' ? randomToken() : null;
	const row: MockInvoiceSend = {
		id: newId<InvoiceSendId>(),
		tenantId: invoice.tenantId,
		invoiceId: invoice.id,
		kind: delivery.kind,
		level: delivery.level,
		documentId: delivery.documentId,
		recipient: delivery.to,
		method: delivery.method,
		sentAt: now.toISOString(),
		sentBy: user ? `${user.firstName} ${user.lastName}`.trim() || user.email : '',
		linkExpiresAt: token ? new Date(now.getTime() + linkLifetimeDays * 86_400_000).toISOString() : null,
		openedAt: null,
		openCount: 0,
		// The demo has no mail server: handed over at once.
		delivery: 'sent',
		token,
		attempts: 0,
	};
	db.table('invoiceSends').push(row);
	const locale: Locale = tenant.locale === 'en-US' ? 'en-US' : 'de-CH';
	const bundle = bundleFor(locale);
	const t = (key: string, params: Record<string, string | number>) => interpolate(bundle.get(key) ?? key, params);
	const date = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString(locale);
	const params = {
		tenant: tenant.name,
		number: invoice.number,
		level: delivery.level ?? 0,
		due: date(invoice.dueDate),
	};
	const body = token
		? t('mail.invoice.body_link', {
				...params,
				link: webLink(location.href, publicRoutes.invoice(token)),
				expires: date(row.linkExpiresAt!),
			})
		: t(delivery.kind === 'invoice' ? 'mail.invoice.body_attachment' : 'mail.invoice.reminder_body', params);
	db.table('mails').push(
		stamp<MailMessage>({
			id: newId<MailId>(),
			tenantId: invoice.tenantId,
			folder: 'sent',
			from: sender?.address ?? (tenant.invoiceSettings.replyTo || user?.email || ''),
			fromName: sender?.displayName ?? tenant.name,
			to: [delivery.to],
			subject: t(delivery.kind === 'invoice' ? 'mail.invoice.subject' : 'mail.invoice.reminder_subject', params),
			body,
			sentAt: row.sentAt,
			read: true,
			starred: false,
			partyId: invoice.partyId,
			messageId: null,
			delivery: 'sent',
		}),
	);
	appendAudit(db, {
		tenantId: invoice.tenantId,
		actorId,
		action: delivery.kind === 'invoice' ? 'invoice.sent' : 'invoice.reminder_sent',
		target: { kind: 'invoice', id: invoice.id, label: invoice.number },
	});
	return sendView(row);
}

export function sendView({ token: _token, attempts: _attempts, ...row }: MockInvoiceSend): InvoiceSend {
	return row;
}

function randomToken() {
	const bytes = crypto.getRandomValues(new Uint8Array(24));
	return btoa(String.fromCharCode(...bytes))
		.replaceAll('+', '-')
		.replaceAll('/', '_')
		.replace(/=+$/, '');
}
