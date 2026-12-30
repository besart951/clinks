import { invoiceTotals } from '@clinks/domain/money';
import type { PartyId } from '@clinks/domain/ids';
import type { Appointment } from '@clinks/domain/appointments';
import type { Invoice } from '@clinks/domain/invoices';
import type { Workspace } from '../../workspace-context.ts';

type SenderCardContext = {
	readonly api: Pick<Workspace['api'], 'appointments' | 'invoices'>;
	readonly session: Pick<Workspace['session'], 'can' | 'hasModule'>;
};

/** What the card about a mail's sender shows from the other modules: the next appointment and what is owed. */
export interface SenderFacts {
	next: Appointment | null;
	/** Invoices with something left to pay, and the sum of it in Rappen. */
	open: { count: number; balance: number } | null;
}

/** Loaded when the card opens, once per sender; each part only with the right to see it. */
export class SenderCardModel {
	facts = $state.raw<SenderFacts | null>(null);
	#loading: Promise<void> | null = null;
	readonly #workspace: SenderCardContext;
	readonly #partyId: PartyId;

	constructor(workspace: SenderCardContext, partyId: PartyId) {
		this.#workspace = workspace;
		this.#partyId = partyId;
	}

	load() {
		this.#loading ??= this.#load();
		return this.#loading;
	}

	async #load() {
		const { api, session } = this.#workspace;
		const id = this.#partyId;
		const now = new Date().toISOString();
		const [appointments, invoices] = await Promise.all([
			session.can('calendar.read')
				? api.appointments.list((row) => row.partyId === id && row.start >= now && row.status !== 'cancelled')
				: Promise.resolve(null),
			session.can('finance.read') && session.hasModule('finance')
				? api.invoices.list((row) => row.partyId === id && row.status !== 'draft' && row.status !== 'cancelled')
				: Promise.resolve(null),
		]).catch(() => [null, null] as const);
		const owing = (invoices ?? []).filter((invoice: Invoice) => invoiceTotals(invoice).balance > 0);
		this.facts = {
			next: appointments
				? ([...appointments].sort((left, right) => left.start.localeCompare(right.start))[0] ?? null)
				: null,
			open: invoices
				? { count: owing.length, balance: owing.reduce((sum, invoice) => sum + invoiceTotals(invoice).balance, 0) }
				: null,
		};
	}
}
