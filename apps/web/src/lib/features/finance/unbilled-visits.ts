import type { Appointment } from '@clinks/domain/appointments';
import type { PartyId } from '@clinks/domain/ids';
import type { Session } from '../../session/session.svelte.ts';
import { canNavigate } from '../shell/navigation-items.ts';

type ClientAppointment = Appointment & { partyId: PartyId };

export function invoiceCandidate(row: Appointment): row is ClientAppointment {
	return row.billedInvoiceId === null && row.partyId !== null && row.status !== 'cancelled';
}

export function canReviewVisits(session: Pick<Session, 'can' | 'hasModule'>) {
	return (
		session.can('calendar.read') &&
		canNavigate({ module: 'spitex', permission: 'spitex.read' }, session) &&
		canNavigate({ module: 'finance', permission: 'finance.read' }, session)
	);
}

/** A subset of the editor's candidates. Only completed visits need attention on the dashboard. */
export function unbilledVisit(row: Appointment, now: Date): row is ClientAppointment {
	return (
		row.kind === 'spitex' && row.status === 'done' && invoiceCandidate(row) && Date.parse(row.start) < now.getTime()
	);
}

/** Oldest first. Names can coincide, so group by client ID. */
export function visitsToBill(rows: readonly Appointment[], now: Date) {
	const visits = rows
		.filter((row) => unbilledVisit(row, now))
		.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
	return Map.groupBy(visits, (row) => row.partyId);
}
