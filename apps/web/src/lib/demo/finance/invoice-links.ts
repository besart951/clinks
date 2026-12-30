import { linkAttempts, samePostcode } from '@clinks/domain/invoicing';
import { toContactable } from '@clinks/domain/party-contactable';
import { buildPartyAggregateFromCache } from '../../data/parties/aggregate.ts';
import { type RequestContext } from '../../data/repository.ts';
import { mockError } from '../repository.ts';
import type { TableRequest } from '../../data/database.ts';
import type { InvoiceLinks } from '../../data/finance/invoice-delivery.ts';

/** The public link grants access only to the originating tenant's invoice and PDF. */
export function demoInvoiceLinks(db: TableRequest, context: Pick<RequestContext, 'localize'>): InvoiceLinks {
	function invalid() {
		return mockError(context, 'not_found', 'error.ws.invoice_link_invalid');
	}
	function resolve(token: string) {
		const row = db.table('invoiceSends').find((send) => send.method === 'link' && send.token === token);
		if (!token || !row?.linkExpiresAt || !(Date.parse(row.linkExpiresAt) > Date.now())) throw invalid();
		const invoice = db.table('invoices').find((item) => item.id === row.invoiceId && item.tenantId === row.tenantId);
		if (!invoice) throw invalid();
		return { row, invoice, expiresAt: row.linkExpiresAt };
	}
	const locked = () => mockError(context, 'locked', 'error.ws.invoice_link_locked');
	return {
		linkDetails(token) {
			return db.request(() => {
				const { row, invoice, expiresAt } = resolve(token);
				const tenant = db.table('tenants').find((t) => t.id === row.tenantId);
				if (!tenant) throw invalid();
				return { tenantName: tenant.name, number: invoice.number, kind: row.kind, level: row.level, expiresAt };
			});
		},
		async open(token, postcode) {
			// Commit a failed attempt before reporting it. Aborted writes and invalid links must not consume an attempt.
			const result = await db.request(() => {
				const { row, invoice } = resolve(token);
				if (row.attempts >= linkAttempts) throw locked();
				const agg = buildPartyAggregateFromCache(db, row.tenantId, invoice.partyId);
				const billing = agg ? toContactable(agg, 'billing') : null;
				if (!samePostcode(postcode, billing?.address?.zip ?? '')) {
					row.attempts++;
					return { ok: false as const, locked: row.attempts >= linkAttempts };
				}
				const document = db
					.table('documents')
					.find((item) => item.id === row.documentId && item.tenantId === row.tenantId);
				if (!document) throw invalid();
				row.openedAt ??= new Date().toISOString();
				row.openCount++;
				return { ok: true as const, file: { name: document.name, url: document.dataUrl } };
			}, ['invoiceSends']);
			if (result.ok) return result.file;
			if (result.locked) throw locked();
			throw mockError(context, 'validation', 'error.ws.invoice_link_postcode');
		},
	};
}
