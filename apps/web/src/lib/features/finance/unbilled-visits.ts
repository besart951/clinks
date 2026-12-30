import type { ListQueries } from '../../data/workspace-api.ts';
import type { Appointment } from '@clinks/domain/appointments';
import { Resource } from '../../state/resource.svelte.ts';
import { tenantZone } from '../../state/tenant-day.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { occurredCare, estimatedAmount } from '@clinks/domain/insights';
import type { CareMonth, VisitService } from '@clinks/domain/care-services';
import type { Invoice } from '@clinks/domain/invoices';
import { calendarDatesIn } from '@clinks/domain/zoned-day';
import type { AppointmentId, InvoiceId, PartyId } from '@clinks/domain/ids';
import type { Session } from '../../session/session.svelte.ts';

type UnbilledVisitsContext = Pick<Workspace, 'changes'> & {
	readonly api: ListQueries<'appointments' | 'careMonths' | 'invoices' | 'visitServices'> & {
		readonly parties: Pick<Workspace['api']['parties'], 'get'>;
	};
	readonly session: Pick<Workspace['session'], 'can' | 'tenant'>;
};

type ClientAppointment = Appointment & { partyId: PartyId };

export function invoiceCandidate(row: Appointment): row is ClientAppointment {
	return row.billedInvoiceId === null && row.partyId !== null && row.status !== 'cancelled';
}

export function canReviewVisits(session: Pick<Session, 'can' | 'hasModule'>) {
	return (
		session.can('calendar.read') &&
		session.hasModule('spitex') &&
		session.can('spitex.read') &&
		session.hasModule('finance') &&
		session.can('finance.read')
	);
}

/** A subset of the editor's candidates. Only completed visits need attention on the dashboard. */
export function unbilledVisit(row: Appointment, now: Date): row is ClientAppointment {
	return row.kind === 'spitex' && invoiceCandidate(row) && occurredCare(row, now);
}

/** Oldest first. Names can coincide, so group by client ID. */
export function visitsToBill(rows: readonly Appointment[], now: Date, invoices: readonly Invoice[] = []) {
	const linked = visitInvoices(invoices);
	const visits = rows
		.filter((row) => unbilledVisit(row, now))
		.filter((row) => !linked.has(row.id))
		.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
	return Map.groupBy(visits, (row) => row.partyId);
}

export function visitReviewPath(partyId: PartyId, month?: string) {
	return `/finance/invoices/new?contact=${partyId}&visits=1${month ? '&month=' + month.slice(0, 7) : ''}`;
}

/** A draft has no backlink on the appointment yet. Never count a credit note as a reservation. */
export function visitInvoices(invoices: readonly Invoice[], editing?: InvoiceId | null) {
	const linked = new Map<AppointmentId, Invoice>();
	for (const invoice of invoices) {
		if (invoice.id === editing || invoice.kind !== 'invoice' || invoice.status === 'cancelled') continue;
		for (const id of invoice.appointmentIds) linked.set(id, invoice);
	}
	return linked;
}

export function reviewVisits(data: {
	partyId: PartyId;
	appointments: Appointment[];
	services: VisitService[];
	months: CareMonth[];
	invoices: Invoice[];
	zone: string;
	now: Date;
}) {
	const date = calendarDatesIn(data.zone);
	const linked = visitInvoices(data.invoices);
	const byId = new Map(data.invoices.map((row) => [row.id, row]));
	const services = Map.groupBy(
		data.services.filter((s) => s.partyId === data.partyId),
		(row) => row.appointmentId,
	);
	const closed = new Set(data.months.filter((m) => m.partyId === data.partyId).map((m) => m.month.slice(0, 7)));
	return data.appointments
		.filter((a) => a.partyId === data.partyId && a.kind === 'spitex' && occurredCare(a, data.now))
		.sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
		.map((visit) => {
			const day = date(visit.start);
			const positions = services.get(visit.id) ?? [];
			const minutes = positions.reduce((sum, s) => sum + s.minutes, 0);
			const invoice = linked.get(visit.id) ?? (visit.billedInvoiceId ? byId.get(visit.billedInvoiceId) : undefined);
			const state = invoice || visit.billedInvoiceId ? 'linked' : positions.length ? 'ready' : 'missing';
			return {
				visit,
				day,
				positions,
				minutes,
				invoice,
				state,
				closed: closed.has(day.slice(0, 7)),
				estimate: estimatedAmount(visit),
			};
		});
}

export function billingPeriod(rows: ReturnType<typeof reviewVisits>, from: string, to: string) {
	const visible = rows.filter((r) => (!from || r.day >= from) && (!to || r.day <= to));
	const ready = visible.filter((r) => r.state === 'ready');
	return {
		ready,
		missing: visible.filter((r) => r.state === 'missing'),
		linked: visible.filter((r) => r.state === 'linked'),
		minutes: ready.reduce((sum, r) => sum + r.minutes, 0),
	};
}

export function billingResource(workspace: UnbilledVisitsContext, partyId: PartyId) {
	const { api } = workspace;
	return new Resource(
		workspace.changes,
		['parties', 'invoices', 'appointments', 'visitServices', 'careMonths'],
		async () => {
			const ofParty = (v: { partyId: PartyId | null }) => v.partyId === partyId;
			const [client, appointments, invoices, services, months] = await Promise.all([
				workspace.session.can('contacts.read') ? api.parties.get(partyId) : null,
				api.appointments.list(ofParty),
				api.invoices.list(),
				api.visitServices.list(ofParty),
				api.careMonths.list(ofParty),
			]);
			return {
				name: client?.displayName,
				rows: reviewVisits({
					appointments,
					invoices,
					services,
					months,
					partyId,
					zone: tenantZone(workspace.session),
					now: new Date(),
				}),
			};
		},
	);
}
