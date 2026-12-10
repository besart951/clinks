import type { UserId } from '@clinks/domain/ids';
import type { Appointment, AppointmentStatus } from '@clinks/domain/appointments';

/**
 * The appointment board: one column per status, and in Spitex a first column of visits nobody has yet. «Abgesagt»
 * shows only when asked for. Dragging a card sets its status; into «Offen» it gives the visit back, out of it
 * the visit is taken by whoever drags it.
 */
export const boardColumns = ['open', 'planned', 'confirmed', 'done', 'cancelled'] as const;
export type BoardColumn = (typeof boardColumns)[number];

export interface BoardOptions {
	/** Spitex: unassigned visits wait in «Offen». */
	open: boolean;
	/** «Abgesagte zeigen». */
	cancelled: boolean;
}

/** The columns on show. */
export function columnsFor(options: BoardOptions): BoardColumn[] {
	return boardColumns.filter(
		(column) => (column !== 'open' || options.open) && (column !== 'cancelled' || options.cancelled),
	);
}

/** Where an appointment stands: done and cancelled ones by their status, an unassigned visit in «Offen». */
export function columnOf(appointment: Pick<Appointment, 'status' | 'assigneeId' | 'kind'>, options: BoardOptions) {
	const { status } = appointment;
	if (status === 'done' || status === 'cancelled') return status;
	if (options.open && appointment.kind === 'spitex' && appointment.assigneeId === null) return 'open';
	return status;
}

export type BoardChange = { status?: AppointmentStatus; assigneeId?: UserId | null };

/** What dropping an appointment in a column changes; null when nothing does. */
export function changeFor(
	appointment: Pick<Appointment, 'status' | 'assigneeId' | 'kind'>,
	column: BoardColumn,
	options: BoardOptions & { me: UserId | null },
): BoardChange | null {
	if (column === columnOf(appointment, options)) return null;
	if (column === 'open')
		return { assigneeId: null, ...(appointment.status === 'planned' ? {} : { status: 'planned' }) };
	const change: BoardChange = appointment.status === column ? {} : { status: column };
	// Taken out of «Offen» into the plan: whoever drags it takes the visit.
	if (column !== 'cancelled' && columnOf(appointment, options) === 'open' && options.me) change.assigneeId = options.me;
	return change;
}
