import type { Tx } from '@clinks/db/scope';
import { emptyAddress } from '@clinks/domain/address';
import { toContactable } from '@clinks/domain/party-contactable';
import { loadPartyAggregate } from '../parties/aggregate.ts';
import { loadPhysioBilling } from './physio-billing.ts';
import type { Invoice } from '@clinks/domain/invoices';
import type { InvoicePrint } from '../ports/invoice-pdf.ts';

/** Resolve the billing address and tariff data in the same scope as the invoice lock. */
export async function printableInvoice(tx: Tx, invoice: Invoice): Promise<Omit<InvoicePrint, 'reminder' | 'now'>> {
	const { tenantId } = invoice;
	const tenant = await tx
		.selectFrom('tenants')
		.select([
			'name',
			'address',
			'vatNumber',
			'iban',
			'qrIban',
			'brandColor',
			'logoDataUrl',
			'invoiceSettings',
			'locale',
		])
		.where('id', '=', tenantId)
		.executeTakeFirstOrThrow();
	const aggregate = await loadPartyAggregate(tx, invoice.partyId);
	const billing = aggregate ? toContactable(aggregate, 'billing') : null;
	const locale: 'de-CH' | 'en-US' = tenant.locale === 'en-US' ? 'en-US' : 'de-CH';

	return {
		tenant,
		recipient: billing
			? {
					name: billing.displayName,
					address: billing.address ?? emptyAddress(),
				}
			: null,

		invoice,
		locale,
		physio: await loadPhysioBilling(tx, tenantId, invoice),
	};
}
