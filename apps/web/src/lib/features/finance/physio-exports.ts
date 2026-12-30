import type { Invoice } from '@clinks/domain/invoices';
import { type PhysioBillingData } from '@clinks/domain/physio-billing';
import type { Workspace } from '../../workspace-context.ts';
import { exportDestination, type ExportHost } from '../export/destination.ts';
import { type BillingSources } from './billing-data.ts';

export type ExportContext = Pick<Workspace, 't'> &
	ExportHost & {
		readonly session: Pick<Workspace['session'], 'tenant'>;
		readonly i18n: Pick<Workspace['i18n'], 'date'>;
	};
export class PhysioExports {
	constructor(
		private readonly workspace: ExportContext,
		private readonly sources: () => Pick<BillingSources, 'contacts'> | null,
	) {}

	async downloadXml(data: PhysioBillingData) {
		const destination = exportDestination(this.workspace);
		const { physioGeneralInvoiceXml } = await import('@clinks/invoice-xml/physio');
		const xml = physioGeneralInvoiceXml(data, new Date());
		const name = `generalInvoice ${data.invoice.number}.xml`.replace(/[^\p{L}\p{N} ._-]/gu, '-');
		destination.save(new File([xml], name, { type: 'application/xml' }), name);
	}

	/** The Rückforderungsbeleg as it will be archived: rendered here for a draft, the same layout as the server's. */
	async downloadReclaim(data: PhysioBillingData, invoice: Invoice) {
		const destination = exportDestination(this.workspace);
		const tenant = this.workspace.session.tenant;
		if (!tenant) return;
		const [{ renderInvoicePdf }, { physioReclaim }, { browserPdfAssets }] = await Promise.all([
			import('@clinks/invoice-pdf/render'),
			import('@clinks/invoice-pdf/reclaim'),
			import('../../data/finance/invoice-pdf-assets.ts'),
		]);
		destination.check();
		const t = (key: string, params?: Record<string, string | number>) => this.workspace.t(key, params);
		const reclaim = physioReclaim(data, t, (value) => this.workspace.i18n.date(value));
		const party = this.sources()?.contacts.find((view) => view.id === invoice.partyId);
		const bytes = await renderInvoicePdf(
			{
				tenant,
				recipient: party
					? { name: party.billing.displayName, address: party.billing.address ?? data.patient.address }
					: null,
				invoice,
				reclaim,
				locale: tenant.locale === 'en-US' ? 'en-US' : 'de-CH',
				t,
			},
			await browserPdfAssets(),
		);
		const name = `${reclaim.title} ${invoice.number}.pdf`.replace(/[^\p{L}\p{N} ._-]/gu, '-');
		destination.save(new File([new Uint8Array(bytes)], name, { type: 'application/pdf' }), name);
	}
}
