import { today } from '@clinks/domain/dates';
import type { InvoiceId, PartyId } from '@clinks/domain/ids';
import { effectiveStatus, invoiceTotals, nextInvoiceNumber } from '@clinks/domain/money';
import { defaultInvoiceSettings, nextReminder } from '@clinks/domain/invoicing';
import type { Invoice } from '@clinks/domain/invoices';
import type { Rappen } from '@clinks/domain/records';
import { loadPartyView, loadPartyViews, partyTableNames, type PartyView } from '../../data/parties.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';

/** One invoice with its payments and the actions along its life cycle. */
export class InvoiceDetailModel {
	readonly resource: Resource<{ invoice: Invoice; contact: PartyView | null }>;
	#workspace: Workspace;

	constructor(workspace: Workspace, id: InvoiceId) {
		this.#workspace = workspace;
		this.resource = new Resource(workspace.db, ['invoices', ...partyTableNames], async () => {
			const invoice = await workspace.api.invoices.get(id);
			const contact = await loadPartyView(workspace, invoice.partyId).catch(() => null);
			return { invoice, contact };
		});
	}

	get status() {
		return this.resource.data ? effectiveStatus(this.resource.data.invoice, today()) : 'draft';
	}

	get totals() {
		return this.resource.data ? invoiceTotals(this.resource.data.invoice) : null;
	}

	/** The reminder this invoice can get next, if any, and whether it is due today. */
	get nextReminder() {
		const invoice = this.resource.data?.invoice;
		const settings = this.#workspace.session.tenant?.invoiceSettings ?? defaultInvoiceSettings;
		return invoice ? nextReminder(invoice, settings, today()) : null;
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
				const all = this.#workspace.sync ? [] : await api.list();
				return api.create({
					...invoice,
					number: this.#workspace.sync ? '' : nextInvoiceNumber(all, new Date().getFullYear()),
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

/** The list filter that shows the invoices whose next reminder is due. */
export const reminderDueFilter = 'reminder_due';
/** A filter value beside the statuses: overdue or already reminded, what the start page counts as overdue. */
export const lateFilter = 'late';

/** One row of the invoice list: the invoice with its contact, the status as of today and its totals. */
export interface InvoiceListRow {
	invoice: Invoice;
	contact: PartyView | null;
	status: ReturnType<typeof effectiveStatus>;
	totals: ReturnType<typeof invoiceTotals>;
	reminderDue: boolean;
}

export class InvoiceListModel {
	readonly resource: Resource<{ invoices: Invoice[]; contacts: Map<PartyId, PartyView> }>;
	status = $state<string>('');
	search = $state('');
	readonly #workspace: Workspace;

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
		this.resource = new Resource(workspace.db, ['invoices', ...partyTableNames], async () => {
			const [invoices, contacts] = await Promise.all([
				workspace.api.invoices.list(),
				loadPartyViews(workspace).catch(() => []),
			]);
			return { invoices, contacts: new Map(contacts.map((contact) => [contact.id, contact])) };
		});
	}

	/** What an invoice is found by besides its number: the party's name and the organisations a person works for. */
	#names(contact: PartyView | null): string {
		if (!contact) return '';
		const contacts = this.resource.data?.contacts;
		const employers = contact.aggregate.employments.map(
			(employment) => contacts?.get(employment.organizationPartyId)?.name ?? '',
		);
		return [contact.name, ...employers].join(' ');
	}

	get rows(): InvoiceListRow[] {
		const data = this.resource.data;
		if (!data) return [];
		const query = this.search.trim().toLowerCase();
		const day = today();
		return data.invoices
			.map((invoice) => ({
				invoice,
				contact: data.contacts.get(invoice.partyId) ?? null,
				status: effectiveStatus(invoice, day),
				totals: invoiceTotals(invoice),
				reminderDue: nextReminder(invoice, this.#settings, day)?.due === true,
			}))
			.filter(
				(row) =>
					(!this.status ||
						row.status === this.status ||
						(this.status === reminderDueFilter && row.reminderDue) ||
						(this.status === lateFilter && (row.status === 'overdue' || row.status === 'reminded'))) &&
					(!query || `${row.invoice.number} ${this.#names(row.contact)}`.toLowerCase().includes(query)),
			)
			.sort((left, right) => right.invoice.number.localeCompare(left.invoice.number));
	}

	get summary() {
		const rows = this.resource.data ? this.rows : [];
		const all = this.resource.data?.invoices ?? [];
		const day = today();
		const open = all.filter((invoice) =>
			['open', 'partially_paid', 'overdue', 'reminded'].includes(effectiveStatus(invoice, day)),
		);
		return {
			count: rows.length,
			open: open.reduce((sum, invoice) => sum + invoiceTotals(invoice).balance, 0),
			overdue: open
				.filter((invoice) => ['overdue', 'reminded'].includes(effectiveStatus(invoice, day)))
				.reduce((sum, invoice) => sum + invoiceTotals(invoice).balance, 0),
			drafts: all.filter((invoice) => invoice.status === 'draft').length,
			reminders: all.filter((invoice) => nextReminder(invoice, this.#settings, day)?.due).length,
		};
	}

	get #settings() {
		return this.#workspace.session.tenant?.invoiceSettings ?? defaultInvoiceSettings;
	}
}
