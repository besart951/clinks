import { sql } from 'kysely';
import type { Tx } from '@clinks/db/scope';
import type { InvoiceSettings } from '@clinks/domain/invoicing';
import { toContactable } from '@clinks/domain/party-contactable';
import { ApiError } from '../../errors.ts';
import type { Sender } from '../mail/senders.ts';
import { loadPartyAggregate } from '../parties/aggregate.ts';

type Locale = 'de-CH' | 'en-US';

/**
 * What the mails about one invoice need: names, dates, the recipient's postcode, the file names, and who answers:
 * the business sender, else «Antworten an» of the invoice settings, else the person who sends.
 */
export async function invoiceMailContext(
	tx: Tx,
	scope: { tenantId: string; userId: string },
	invoiceId: string,
	documentId: string,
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
	const file = await tx
		.selectFrom('documents')
		.select('name')
		.where('id', '=', documentId)
		.where((eb) => sql<boolean>`${eb.ref('targets')} @> ${JSON.stringify([{ kind: 'invoice', id: invoiceId }])}::jsonb`)
		.executeTakeFirst();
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
		fileName: file?.name ?? `${number}.pdf`,
	};
}

export type InvoiceMailContext = Awaited<ReturnType<typeof invoiceMailContext>>;
