import type { Appointment } from '../calendar/appointments.ts';
import type { AppointmentId, InvoiceId, PartyId } from '../shared/ids.ts';
import { revenueItems, type PeriodRange } from './insights.ts';
import type { Invoice } from '../finance/invoices.ts';
import type { Rappen } from '../shared/records.ts';

interface Attribution {
	clients: ReadonlySet<PartyId>;
	appointments: readonly Pick<Appointment, 'id' | 'tenantId' | 'kind' | 'partyId' | 'billedInvoiceId'>[];
}
export interface RevenueGroup {
	partyId: PartyId | null;
	amount: Rappen;
	documents: (Pick<Invoice, 'id' | 'number' | 'issueDate' | 'kind'> & { amount: Rappen })[];
}

/** Only an unambiguous link takes precedence over the recipient. A partial sync,
 * multiple clients or hidden appointments must never shift revenue to a payer. */
export function revenueByClient(invoices: readonly Invoice[], range: PeriodRange, source: Attribution): RevenueGroup[] {
	const appointments = new Map(source.appointments.map((a) => [a.id, a]));
	const billed = new Map<InvoiceId, AppointmentId[]>();
	for (const entry of source.appointments) {
		if (!entry.billedInvoiceId) continue;
		const ids = billed.get(entry.billedInvoiceId) ?? [];
		ids.push(entry.id);
		billed.set(entry.billedInvoiceId, ids);
	}
	function clientOf(invoice: Invoice) {
		const ids = new Set([...invoice.appointmentIds, ...(billed.get(invoice.id) ?? [])]);
		if (!ids.size) return source.clients.has(invoice.partyId) ? invoice.partyId : null;
		let client: PartyId | null = null;
		for (const id of ids) {
			const entry = appointments.get(id);
			if (
				!entry?.partyId ||
				entry.tenantId !== invoice.tenantId ||
				(entry.kind !== 'spitex' && entry.kind !== 'physio') ||
				(entry.billedInvoiceId && entry.billedInvoiceId !== invoice.id) ||
				!source.clients.has(entry.partyId) ||
				(client && entry.partyId !== client)
			)
				return null;
			client = entry.partyId;
		}
		return client;
	}
	const groups = new Map<PartyId | null, RevenueGroup>();
	for (const { invoice, amount } of revenueItems(invoices, range)) {
		const partyId = clientOf(invoice);
		const group: RevenueGroup = groups.get(partyId) ?? { partyId, amount: 0, documents: [] };
		const { id, number, kind, issueDate } = invoice;
		group.documents.push({ id, number, kind, issueDate, amount });
		group.amount += amount;
		groups.set(partyId, group);
	}
	for (const group of groups.values())
		group.documents.sort(
			(a, b) => b.issueDate.localeCompare(a.issueDate) || b.number.localeCompare(a.number) || a.id.localeCompare(b.id),
		);
	return [...groups.values()].sort((a, b) => b.amount - a.amount || (a.partyId ?? '').localeCompare(b.partyId ?? ''));
}
