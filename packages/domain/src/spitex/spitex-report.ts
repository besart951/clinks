import {
	addDays,
	addMonths,
	isoWeek,
	minutesBetween,
	startOfMonth,
	startOfWeek,
	toCalendarDate,
	weekDays,
} from '../shared/dates.ts';
import type { UserId } from '../shared/ids.ts';
import type { Appointment } from '../calendar/appointments.ts';
import type { CalendarDate } from '../shared/records.ts';

/**
 * The printouts of the Spitex plan: a tour plan per staff member, the team grid (people × days), the plan per
 * client (to hand over, without internal notes) and the hours per person.
 */
export const reportTemplates = ['tour', 'grid', 'client', 'hours'] as const;
export type ReportTemplate = (typeof reportTemplates)[number];

export const reportSpans = ['day', 'week', 'month'] as const;
export type ReportSpan = (typeof reportSpans)[number];

export interface ReportRange {
	from: CalendarDate;
	to: CalendarDate;
	days: CalendarDate[];
}

/** The day, the week (Monday to Sunday) or the calendar month around `anchor`. */
export function reportRange(span: ReportSpan, anchor: CalendarDate): ReportRange {
	const from = span === 'day' ? anchor : span === 'week' ? startOfWeek(anchor) : startOfMonth(anchor);
	const to = span === 'day' ? anchor : span === 'week' ? addDays(from, 6) : addDays(addMonths(from, 1), -1);
	const days: CalendarDate[] = [];
	for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
	return { from, to, days };
}

/**
 * The visits a printout shows: in the range, not cancelled, of the chosen people (null: everyone, open visits
 * included), in order of time and then person.
 */
export function reportVisits(
	visits: readonly Appointment[],
	range: Pick<ReportRange, 'from' | 'to'>,
	people: ReadonlySet<string> | null,
	dayOf: (timestamp: string) => CalendarDate = toCalendarDate,
): Appointment[] {
	// Apply the latest state before filtering. Moving or cancelling a visit must also
	// remove its earlier version from a partial export.
	const latest = new Map<Appointment['id'], Appointment>();
	for (const visit of visits) {
		const old = latest.get(visit.id);
		if (!old || visit.revision > old.revision || (visit.revision === old.revision && visit.status === 'cancelled'))
			latest.set(visit.id, visit);
	}
	return [...latest.values()]
		.filter((visit) => {
			const date = dayOf(visit.start);
			if (visit.kind !== 'spitex' || visit.status === 'cancelled' || date < range.from || date > range.to) return false;
			return people === null || (visit.assigneeId !== null && people.has(visit.assigneeId));
		})
		.sort(
			(left, right) =>
				left.start.localeCompare(right.start) || (left.assigneeId ?? '').localeCompare(right.assigneeId ?? ''),
		);
}

/** The very same visits as the detail sheet. Leave selected staff with no visits at zero.
 * Null is its own row when the full plan contains open visits. */
export function visitTotals(visits: readonly Appointment[], staff: readonly UserId[]) {
	const totals = new Map<UserId | null, { count: number; minutes: number }>();
	for (const id of staff) totals.set(id, { count: 0, minutes: 0 });
	for (const visit of visits) {
		const row = totals.get(visit.assigneeId) ?? { count: 0, minutes: 0 };
		row.count++;
		row.minutes += minutesBetween(visit.start, visit.end);
		totals.set(visit.assigneeId, row);
	}
	return totals;
}

/** Columns of the hours: the days of a day or a week; the calendar weeks of a month, so the page stays readable. */
export interface HoursColumn {
	key: string;
	days: CalendarDate[];
	/** The ISO week, for month columns. */
	week?: number;
}

export function hoursColumns(span: ReportSpan, range: ReportRange): HoursColumn[] {
	if (span !== 'month') return range.days.map((day) => ({ key: day, days: [day] }));
	const columns = new Map<CalendarDate, HoursColumn>();
	for (const day of range.days) {
		const monday = startOfWeek(day);
		const column = columns.get(monday) ?? { key: monday, days: [], week: isoWeek(day) };
		column.days.push(day);
		columns.set(monday, column);
	}
	return [...columns.values()];
}

/** Minutes of planned visits per person and column, with each person's total. Open visits count for nobody. */
export function hoursByPerson(
	visits: readonly Appointment[],
	people: readonly string[],
	columns: readonly HoursColumn[],
	dayOf: (timestamp: string) => CalendarDate = toCalendarDate,
): { personId: string; minutes: number[]; total: number }[] {
	const minutesByPerson = new Map<string, Map<CalendarDate, number>>();
	for (const visit of visits) {
		if (!visit.assigneeId) continue;
		const days = minutesByPerson.get(visit.assigneeId) ?? new Map<CalendarDate, number>();
		const date = dayOf(visit.start);
		days.set(date, (days.get(date) ?? 0) + minutesBetween(visit.start, visit.end));
		minutesByPerson.set(visit.assigneeId, days);
	}
	return people.map((personId) => {
		const days = minutesByPerson.get(personId);
		const minutes = columns.map((column) => column.days.reduce((sum, day) => sum + (days?.get(day) ?? 0), 0));
		return { personId, minutes, total: minutes.reduce((sum, value) => sum + value, 0) };
	});
}

/** «7:30» for 450 minutes: hours and minutes, as staff and payroll read them. */
export function formatHours(minutes: number): string {
	return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}

/** The weeks of the range, for the team grid of a month (one table per week). */
export function rangeWeeks(range: ReportRange): CalendarDate[][] {
	const weeks: CalendarDate[][] = [];
	for (let monday = startOfWeek(range.from); monday <= range.to; monday = addDays(monday, 7))
		weeks.push(weekDays(monday).filter((day) => day >= range.from && day <= range.to));
	return weeks;
}
