import { addDays, daysBetween, isoWeekday, startOfWeek } from '../shared/dates.ts';
import type { VisitNeed } from './care.ts';
import type { CalendarDate } from '../shared/records.ts';

type Period = Pick<VisitNeed, 'startsOn' | 'endsOn' | 'intervalDays' | 'intervalWeeks' | 'weekdays'>;

export const maxVisitInterval = 32767;

export function validVisitInterval(value: number): boolean {
	return Number.isInteger(value) && value >= 1 && value <= maxVisitInterval;
}

// If all chosen weekdays have passed, start the cycle in the next calendar week.
function firstWeek(need: Period): CalendarDate {
	const weekday = isoWeekday(need.startsOn);
	const monday = startOfWeek(need.startsOn);
	return need.weekdays.some((day) => day >= weekday) ? monday : addDays(monday, 7);
}

/** Keep the original rhythm even after a gap or an individually rescheduled visit. */
export function nextVisitNeedStart(need: Period, today: CalendarDate): CalendarDate {
	const first = need.endsOn >= today ? addDays(need.endsOn, 1) : today;
	if (need.intervalDays) {
		const remainder = daysBetween(need.startsOn, first) % need.intervalDays;
		return remainder ? addDays(first, need.intervalDays - remainder) : first;
	}
	if (!need.intervalWeeks || need.intervalWeeks === 1) return first;
	const week = startOfWeek(first);
	const elapsed = daysBetween(firstWeek(need), week) / 7;
	const remainder = elapsed % need.intervalWeeks;
	if (!remainder && need.weekdays.some((day) => day >= isoWeekday(first))) return first;
	return addDays(week, (need.intervalWeeks - remainder) * 7);
}

/** A planning period covers at most 93 calendar days, including both endpoints. */
export function visitNeedDays(need: Period): CalendarDate[] {
	const span = (Date.parse(need.endsOn) - Date.parse(need.startsOn)) / 86400000;
	if (!Number.isInteger(span) || span < 0 || span > 92) return [];
	if (need.intervalDays != null) {
		const step = need.intervalDays;
		if (need.intervalWeeks != null || need.weekdays.length || !validVisitInterval(step)) return [];
		return Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => addDays(need.startsOn, i * step));
	}
	const weeks = need.intervalWeeks ?? 1;
	if (!need.weekdays.length || !validVisitInterval(weeks)) return [];
	const firstMonday = daysBetween(need.startsOn, firstWeek(need));
	const days: CalendarDate[] = [];
	for (let offset = Math.max(firstMonday, 0); offset <= span; offset++) {
		if (Math.floor((offset - firstMonday) / 7) % weeks !== 0) continue;
		const day = addDays(need.startsOn, offset);
		if (need.weekdays.includes(isoWeekday(day))) days.push(day);
	}
	return days;
}

type Recurrence = Period & Pick<VisitNeed, 'weeklyPlan'>;

/** Calendar weeks, never elapsed hours. A null override stops only the chosen weekday. */
export function weekdayOverride(need: Pick<VisitNeed, 'weeklyPlan'>, date: CalendarDate) {
	const day = isoWeekday(date);
	return need.weeklyPlan?.overrides?.findLast((o) => o.weekday === day && o.from <= date);
}

export function activeWeekdays(need: Pick<VisitNeed, 'weeklyPlan' | 'weekdays'>, date: CalendarDate) {
	return need.weekdays.filter(
		(day) => need.weeklyPlan?.overrides?.findLast((o) => o.weekday === day && o.from <= date)?.values !== null,
	);
}

export function scheduledOn(need: Recurrence, date: CalendarDate) {
	const end = need.weeklyPlan ? need.weeklyPlan.until : need.endsOn;
	if (date < need.startsOn || (end && date > end)) return false;
	if (need.intervalDays) return daysBetween(need.startsOn, date) % need.intervalDays === 0;
	return (
		need.weekdays.includes(isoWeekday(date)) &&
		daysBetween(firstWeek(need), startOfWeek(date)) % (7 * (need.intervalWeeks ?? 1)) === 0 &&
		weekdayOverride(need, date)?.values !== null
	);
}

export function projectedEnd(from: CalendarDate, until: string | null) {
	const end = addDays(from, 92);
	return until && until < end ? until : end;
}

/** Only append missing original dates. Cancellations, moves and exceptions own their date forever. */
export function missingWeeklyDates(
	need: Recurrence,
	from: CalendarDate,
	through: CalendarDate,
	occupied: ReadonlySet<string>,
) {
	if (!need.weeklyPlan) return [];
	const result: string[] = [];
	const bound = projectedEnd(from, through);
	for (let offset = 0; offset <= 92; offset++) {
		const date = addDays(from, offset);
		if (date > bound) break;
		if (!occupied.has(date) && scheduledOn(need, date)) result.push(date);
	}
	return result;
}
