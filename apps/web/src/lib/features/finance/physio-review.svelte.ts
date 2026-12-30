import type { Invoice } from '@clinks/domain/invoices';
import { needsInvoiceIntermediary } from '@clinks/domain/invoicing';
import { blocksIssuing, sessionCount } from '@clinks/domain/physio-billing';
import { sessionScope } from '../../data/session-scope.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { billingTables, loadBillingSources, type BillingReader, type BillingSources } from './billing-data.ts';
import { PhysioBilling } from './physio-billing.ts';
import { PhysioExports, type ExportContext } from './physio-exports.ts';

type ReviewSource = BillingReader & ExportContext & Pick<Workspace, 'changes' | 'run'>;

export class PhysioInvoiceReview {
	readonly resource: Resource<BillingSources>;
	readonly #billing: PhysioBilling;
	readonly #downloads: PhysioExports;
	readonly #scope: ReturnType<typeof sessionScope>;
	readonly #source: ReviewSource;
	busy = $state(false);

	constructor(source: ReviewSource) {
		this.#source = source;
		const scope = (this.#scope = sessionScope(source));
		this.resource = new Resource(source.changes, billingTables, async () => {
			scope.check();
			const sources = await loadBillingSources(source);
			scope.check();
			return sources;
		});
		const sources = () => (this.resource.status === 'ready' ? this.resource.data : null);
		this.#billing = new PhysioBilling(source, sources);
		this.#downloads = new PhysioExports(source, sources);
	}

	/** A clear check is a result. Until the tariff sources arrive there is no result. */
	review(invoice: Invoice) {
		if (invoice.tenantId !== this.#scope.tenantId || !this.#scope.active()) return null;
		const data = this.#billing.data(invoice);
		if (!data) return null;
		const issues = this.#billing.issues(data);
		const prescription = this.#billing
			.prescriptionsOf(invoice.partyId)
			.find((row) => row.id === invoice.physioCase?.prescriptionId);
		return {
			data,
			issues,
			prescription,
			checked: !blocksIssuing(issues),
			payant: needsInvoiceIntermediary(invoice),
			sessions: data.sessionsBefore + sessionCount(invoice.lines),
			settings: this.#billing.settings,
			pointValue: this.#billing.pointValue(invoice.issueDate),
		};
	}

	async download(kind: 'xml' | 'reclaim', invoice: Invoice) {
		if (this.busy) return;
		const result = this.review(invoice);
		if (!result) return;
		this.busy = true;
		try {
			await this.#source.run(() =>
				kind === 'xml'
					? this.#downloads.downloadXml(result.data)
					: this.#downloads.downloadReclaim(result.data, invoice),
			);
		} finally {
			this.busy = false;
		}
	}
}
