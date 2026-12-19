import type { Appointment } from '@clinks/domain/appointments';
import { minutesBetween, toCalendarDate } from '@clinks/domain/dates';
import type { CalendarDate } from '@clinks/domain/records';

/** As in the grid, an overnight visit belongs to the day it starts on, with its full duration. */
export function visitsOn<T extends Pick<Appointment, 'start' | 'status'>>(visits: readonly T[], date: CalendarDate) {
	return visits.filter((row) => row.status !== 'cancelled' && toCalendarDate(row.start) === date);
}

/** Count a visit just once if its source and destination are both present during a move. */
export function tourTotal(visits: readonly Pick<Appointment, 'id' | 'start' | 'end' | 'assigneeId'>[]) {
	const unique = new Map(visits.map((visit) => [visit.id, visit]));
	let minutes = 0;
	let open = 0;
	for (const visit of unique.values()) {
		minutes += minutesBetween(visit.start, visit.end);
		if (visit.assigneeId === null) open++;
	}
	return { count: unique.size, minutes, open };
}

/** A full working day: the end of a person's load bar. */
export const dayTargetMinutes = 8 * 60;
/** Beyond this a day counts as overbooked and shows in red. */
export const overloadMinutes = 8.5 * 60;

/** «7:30» rather than «07:30», for hours of work rather than a time of day. */
export function workHours(minutes: number): string {
	const sign = minutes < 0 ? '-' : '';
	const total = Math.abs(Math.round(minutes));
	return `${sign}${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** How full a person's day is: the bar's share (0–1) and whether it is overbooked. */
export function dayLoad(minutes: number): { share: number; over: boolean } {
	return { share: Math.min(1, Math.max(0, minutes / dayTargetMinutes)), over: minutes > overloadMinutes };
}

/** «1 Einsatz», «3 Einsätze». */
export function visitCount(
	workspace: { t(key: string, params?: Record<string, string | number>): string },
	count: number,
) {
	return count === 1 ? workspace.t('ui.ws.spitex.count_one') : workspace.t('ui.ws.spitex.count', { count });
}
