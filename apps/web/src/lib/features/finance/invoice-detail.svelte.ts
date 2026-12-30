import { today } from '@clinks/domain/dates';
import type { InvoiceId } from '@clinks/domain/ids';
import type { Invoice } from '@clinks/domain/invoices';
import { defaultInvoiceSettings, needsInvoiceIntermediary, nextReminder } from '@clinks/domain/invoicing';
import { effectiveStatus, invoiceTotals } from '@clinks/domain/money';
import type { Rappen } from '@clinks/domain/records';
import type { PartyReader } from '../../data/parties/directory.ts';
import { loadPartyView, partyTableNames, type PartyView } from '../../data/parties/directory.ts';
import { Resource } from '../../state/resource.svelte.ts';
import { TenantDay } from '../../state/tenant-day.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';

type InvoiceDetailContext = PartyReader &
	Pick<Workspace, 'changes' | 'run'> & {
		readonly api: Pick<Workspace['api'], 'invoices'>;
		readonly session: Pick<Workspace['session'], 'tenant'>;
	};

/** One invoice with its payments and the actions along its life cycle. */
export class InvoiceDetailModel {
	readonly day: TenantDay;
	readonly resource: Resource<{ invoice: Invoice; contact: PartyView | null }>;
	#workspace: InvoiceDetailContext;

	constructor(workspace: InvoiceDetailContext, id: InvoiceId) {
		this.#workspace = workspace;
		this.day = new TenantDay(workspace.session);
		this.resource = new Resource(workspace.changes, ['invoices', ...partyTableNames], async () => {
			const invoice = await workspace.api.invoices.get(id);
			const contact = await loadPartyView(workspace, invoice.partyId).catch(() => null);
			return { invoice, contact };
		});
	}

	get status() {
		return this.resource.data ? effectiveStatus(this.resource.data.invoice, this.day.value) : 'draft';
	}

	get totals() {
		return this.resource.data ? invoiceTotals(this.resource.data.invoice) : null;
	}

	get deliveryBlocked() {
		const invoice = this.resource.data?.invoice;
		return !!invoice && needsInvoiceIntermediary(invoice);
	}

	/** The reminder this invoice can get next, if any, and whether it is due today. */
	get nextReminder() {
		const invoice = this.resource.data?.invoice;
		const settings = this.#workspace.session.tenant?.invoiceSettings ?? defaultInvoiceSettings;
		return invoice ? nextReminder(invoice, settings, this.day.value) : null;
	}

	issue() {
		return this.#patch({ status: 'open' }, 'ui.ws.invoice.issued');
	}

	recordPayment(amount: Rappen, date: string) {
		const invoice = this.resource.data!.invoice;
		return this.#patch({ payments: [...invoice.payments, { date, amount }] }, 'ui.ws.invoice.payment_recorded');
	}

	cancel() {
		return this.#patch({ status: 'cancelled' }, 'ui.ws.invoice.cancelled');
	}

	async duplicate(): Promise<Invoice | null> {
		const invoice = this.resource.data!.invoice;
		const api = this.#workspace.api.invoices;
		return this.#workspace.run(
			async () => {
				return api.create({
					...invoice,
					number: '',
					status: 'draft',
					issueDate: today(),
					dueDate: invoice.dueDate,
					payments: [],
					reminderLevel: 0,
					reminders: [],
					appointmentIds: [],
					documentId: null,
					pdfSha256: null,
				});
			},
			{ success: 'ui.ws.invoice.duplicated' },
		);
	}

	async remove(): Promise<boolean> {
		const invoice = this.resource.data!.invoice;
		const api = this.#workspace.api.invoices;
		return (
			(await this.#workspace.run(() => api.remove(invoice.id), {
				success: 'ui.ws.invoice.deleted',
				undo: () => api.restore(invoice),
			})) !== null
		);
	}

	#patch(patch: Partial<Invoice>, success: string, params: { [name: string]: string | number } = {}) {
		const invoice = this.resource.data!.invoice;
		return this.#workspace.run(() => this.#workspace.api.invoices.update(invoice.id, invoice.revision, patch), {
			success,
			successParams: { number: invoice.number, ...params },
		});
	}
}
