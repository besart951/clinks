import type { BankEntryView, BankImportView } from '@clinks/contracts/finance';
import { today } from '@clinks/domain/dates';
import type { InvoiceId } from '@clinks/domain/ids';
import { effectiveStatus, invoiceTotals } from '@clinks/domain/money';
import type { PartyReader } from '../../data/parties/directory.ts';
import { loadPartyViews } from '../../data/parties/directory.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';

type PaymentsContext = PartyReader &
	Pick<Workspace, 'changes' | 'run'> & {
		readonly api: Pick<Workspace['api'], 'invoices'>;
		readonly bankImports: Pick<Workspace['bankImports'], 'assign' | 'ignore' | 'import' | 'imports' | 'openEntries'>;
		readonly i18n: Pick<Workspace['i18n'], 'money'>;
	};

export interface OpenInvoiceOption {
	id: InvoiceId;
	label: string;
}

/** Finance › Zahlungseingang: import bank files, assign the credits no reference matched. */
export class PaymentsModel {
	readonly resource: Resource<{ imports: BankImportView[]; entries: BankEntryView[]; invoices: OpenInvoiceOption[] }>;
	busy = $state(false);
	/** The last import, shown until the next one. */
	result = $state<BankImportView | null>(null);
	readonly #workspace: PaymentsContext;

	constructor(workspace: PaymentsContext) {
		this.#workspace = workspace;
		this.resource = new Resource(workspace.changes, ['invoices', 'bankImports', 'bankEntries'], async () => {
			const bank = workspace.bankImports;
			const [imports, entries, invoices, contacts] = await Promise.all([
				bank.imports(),
				bank.openEntries(),
				workspace.api.invoices.list(),
				loadPartyViews(workspace).catch(() => []),
			]);
			const names = new Map(contacts.map((contact) => [contact.id, contact.name]));
			const day = today();
			const open = invoices
				.filter((invoice) => ['open', 'partially_paid', 'overdue', 'reminded'].includes(effectiveStatus(invoice, day)))
				.sort((left, right) => left.number.localeCompare(right.number))
				.map((invoice) => ({
					id: invoice.id,
					label: `${invoice.number} · ${names.get(invoice.partyId) ?? '—'} · ${workspace.i18n.money(invoiceTotals(invoice).balance)}`,
				}));
			return { imports, entries, invoices: open };
		});
	}

	async upload(file: File | undefined) {
		if (!file || this.busy) return;
		this.busy = true;
		this.result = null;
		try {
			const result = await this.#workspace.run(async () =>
				this.#workspace.bankImports.import({ name: file.name, content: await file.text() }),
			);
			if (result) {
				this.result = result;
				void this.resource.reload(true);
			}
		} finally {
			this.busy = false;
		}
	}

	async assign(entry: BankEntryView, invoiceId: string) {
		const done = await this.#workspace.run(() => this.#workspace.bankImports.assign(entry.id, invoiceId as InvoiceId), {
			success: 'ui.ws.payments.assigned',
			successParams: { amount: this.#workspace.i18n.money(entry.amount) },
		});
		if (done !== null) void this.resource.reload(true);
	}

	async ignore(entry: BankEntryView) {
		const done = await this.#workspace.run(() => this.#workspace.bankImports.ignore(entry.id), {
			success: 'ui.ws.payments.ignored',
		});
		if (done !== null) void this.resource.reload(true);
	}
}
