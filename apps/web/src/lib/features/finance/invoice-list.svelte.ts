import type { PartyId } from '@clinks/domain/ids';
import { compareDelays, daysOverdue, outstandingBalance } from '@clinks/domain/insights';
import type { Invoice } from '@clinks/domain/invoices';
import { defaultInvoiceSettings, nextReminder } from '@clinks/domain/invoicing';
import { effectiveStatus, invoiceTotals } from '@clinks/domain/money';
import type { PartyReader } from '../../data/parties/directory.ts';
import { loadPartyViews, partyTableNames, type PartyView } from '../../data/parties/directory.ts';
import { Resource } from '../../state/resource.svelte.ts';
import { TenantDay } from '../../state/tenant-day.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';

type InvoiceListContext = PartyReader &
	Pick<Workspace, 'changes'> & {
		readonly api: Pick<Workspace['api'], 'invoices'>;
		readonly session: Pick<Workspace['session'], 'tenant'>;
	};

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
	days: number;
}

export const invoiceSorts = ['number_desc', 'number_asc', 'longest', 'shortest'] as const;
export type InvoiceSort = (typeof invoiceSorts)[number];

export class InvoiceListModel {
	sort = $state<InvoiceSort>('number_desc');
	get byDelay() {
		return this.sort === 'longest' || this.sort === 'shortest';
	}
	get descending() {
		return this.sort === 'number_desc' || this.sort === 'longest';
	}
	chooseSort(value: string) {
		const option = invoiceSorts.find((key) => key === value);
		if (option) this.sort = option;
	}
	toggleDelay() {
		this.sort = this.sort === 'longest' ? 'shortest' : 'longest';
	}
	toggleNumber() {
		this.sort = this.sort === 'number_desc' ? 'number_asc' : 'number_desc';
	}

	readonly day: TenantDay;
	readonly resource: Resource<{ invoices: Invoice[]; contacts: Map<PartyId, PartyView> }>;
	status = $state<string>('');
	search = $state('');
	readonly #workspace: InvoiceListContext;

	constructor(workspace: InvoiceListContext) {
		this.#workspace = workspace;
		this.day = new TenantDay(workspace.session);
		this.resource = new Resource(workspace.changes, ['invoices', ...partyTableNames], async () => {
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

	readonly rows = $derived.by((): InvoiceListRow[] => {
		const data = this.resource.data;
		if (!data) return [];
		const query = this.search.trim().toLowerCase();
		const day = this.day.value;
		return data.invoices
			.map((invoice) => ({
				invoice,
				contact: data.contacts.get(invoice.partyId) ?? null,
				status: effectiveStatus(invoice, day),
				days: daysOverdue(invoice, day),
				totals: invoiceTotals(invoice),
				reminderDue: nextReminder(invoice, this.#settings, day)?.due === true,
			}))
			.filter(
				(row) =>
					(!this.status ||
						row.status === this.status ||
						(this.status === reminderDueFilter && row.reminderDue) ||
						(this.status === lateFilter && row.days > 0)) &&
					(!query || `${row.invoice.number} ${this.#names(row.contact)}`.toLowerCase().includes(query)),
			)
			.sort((left, right) => {
				if (this.byDelay) return compareDelays(left, right, this.descending);
				const number = left.invoice.number.localeCompare(right.invoice.number);
				return (this.descending ? -number : number) || left.invoice.id.localeCompare(right.invoice.id);
			});
	});

	get summary() {
		const rows = this.resource.data ? this.rows : [];
		const all = this.resource.data?.invoices ?? [];
		const day = this.day.value;
		const open = all.filter((invoice) => outstandingBalance(invoice) > 0);
		return {
			count: rows.length,
			open: open.reduce((sum, invoice) => sum + invoiceTotals(invoice).balance, 0),
			overdue: open
				.filter((invoice) => daysOverdue(invoice, day) > 0)
				.reduce((sum, invoice) => sum + invoiceTotals(invoice).balance, 0),
			drafts: all.filter((invoice) => invoice.status === 'draft').length,
			reminders: all.filter((invoice) => nextReminder(invoice, this.#settings, day)?.due).length,
		};
	}

	get #settings() {
		return this.#workspace.session.tenant?.invoiceSettings ?? defaultInvoiceSettings;
	}
}
