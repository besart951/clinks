import { fileHash, lockedDocument } from '../documents/locked-document.ts';
import { bundleFor, interpolate, type Locale } from '@clinks/i18n-types/catalog';
import { emptyAddress } from '@clinks/domain/address';
import { toContactable } from '@clinks/domain/party-contactable';
import type { Invoice } from '@clinks/domain/invoices';
import type { PdfReminder } from '@clinks/invoice-pdf/render';
import { type WorkspaceCache } from '../../data/database.ts';
import { buildPartyAggregateFromCache } from '../../data/parties/aggregate.ts';
import type { RequestContext } from '../../data/repository.ts';
import { demoPhysioBilling } from './physio-billing.ts';

/**
 * The demo backend's stand-in for the API's invoice archive (apps/api invoice-archive.ts): an issued invoice gets
 * its PDF/A as a locked document in «Rechnungen», with the SHA-256 on the invoice.
 */
export class MockInvoiceArchive {
	readonly #db: Pick<WorkspaceCache, 'table' | 'merge'>;
	readonly #context: RequestContext;

	constructor(db: Pick<WorkspaceCache, 'table' | 'merge'>, context: RequestContext) {
		this.#db = db;
		this.#context = context;
	}

	/** Runs inside the write; the PDF is made right after, as the server makes it in the same transaction. */
	invoiceChanged(before: Invoice | null, after: Invoice | null) {
		if (!after || after.status === 'draft' || (before && before.status !== 'draft') || after.documentId) return;
		queueMicrotask(() => void this.issue(after.id));
	}

	async issue(invoiceId: Invoice['id']) {
		const tenantId = this.#context.tenantId();
		const actorId = this.#context.actorId();
		if (!tenantId || !actorId || !this.#context.can('finance.write')) return;
		const archived = await this.render(invoiceId, null);
		if (
			!archived ||
			tenantId !== this.#context.tenantId() ||
			actorId !== this.#context.actorId() ||
			!this.#context.can('finance.write')
		)
			return;
		const invoice = this.#db.table('invoices').find((row) => row.id === invoiceId && row.tenantId === tenantId);
		if (!invoice || invoice.documentId || invoice.status === 'draft' || invoice.status === 'cancelled') return;
		this.#db.merge({
			...archived.rows,
			invoices: [
				{ ...invoice, documentId: archived.document.id, pdfSha256: archived.sha256, revision: invoice.revision + 1 },
			],
		});
	}

	/** Renders and stores an invoice or reminder PDF; returns its document and rows to merge. */
	async render(invoiceId: Invoice['id'], reminder: PdfReminder | null) {
		const invoice = this.#db.table('invoices').find((row) => row.id === invoiceId);
		const tenant = this.#db.table('tenants').find((row) => row.id === invoice?.tenantId);
		const actorId = this.#context.actorId();
		if (!invoice || !tenant || !actorId || tenant.id !== this.#context.tenantId()) return null;
		const agg = buildPartyAggregateFromCache(this.#db, tenant.id, invoice.partyId);
		const billing = agg ? toContactable(agg, 'billing') : null;
		const locale: Locale = tenant.locale === 'en-US' ? 'en-US' : 'de-CH';
		const bundle = bundleFor(locale);
		const t = (key: string, params?: Record<string, string | number>) => interpolate(bundle.get(key) ?? key, params);
		// Loaded on first use: the PDF library and fonts stay out of the app's first download.
		const [{ renderInvoicePdf }, { physioReclaim }, { browserPdfAssets }] = await Promise.all([
			import('@clinks/invoice-pdf/render'),
			import('@clinks/invoice-pdf/reclaim'),
			import('../../data/finance/invoice-pdf-assets.ts'),
		]);
		// Physio by tariff: the archived PDF is the Rückforderungsbeleg, as on the server.
		const physio = demoPhysioBilling(this.#db, invoice);
		const date = new Intl.DateTimeFormat(locale, {
			day: '2-digit',
			month: '2-digit',
			year: 'numeric',
			timeZone: 'UTC',
		});
		const reclaim = physio
			? physioReclaim(physio, t, (value) => date.format(new Date(`${value}T00:00:00Z`)))
			: undefined;
		const bytes = await renderInvoicePdf(
			{
				tenant,
				recipient: billing ? { name: billing.displayName, address: billing.address ?? emptyAddress() } : null,
				invoice,
				reminder: reminder ?? undefined,
				reclaim,
				locale,
				t,
			},
			await browserPdfAssets(),
		);
		const sha256 = await fileHash(bytes);
		const name = reminder
			? `${t('ui.ws.pdf.reminder', { level: reminder.level })} ${invoice.number}.pdf`
			: `${reclaim?.title ?? t('ui.ws.invoice.invoice')} ${invoice.number}.pdf`;
		const archived = lockedDocument(this.#db, {
			tenantId: tenant.id,
			actorId,
			name,
			folderName: locale === 'en-US' ? 'Invoices' : 'Rechnungen',
			bytes,
			mimeType: 'application/pdf',
			targets: [{ kind: 'invoice', id: invoice.id }],
		});
		return { ...archived, bytes, sha256 };
	}
}
