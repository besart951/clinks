import { addDays, daysBetween, isoWeekday } from './dates.ts';
import type { VisitNeed } from './care.ts';

type Period = Pick<VisitNeed, 'startsOn' | 'endsOn' | 'intervalDays'>;

/** Keep the original rhythm even after a gap or an individually rescheduled visit. */
export function nextVisitNeedStart(need: Period, today: string): string {
	const first = need.endsOn >= today ? addDays(need.endsOn, 1) : today;
	if (!need.intervalDays) return first;
	const remainder = daysBetween(need.startsOn, first) % need.intervalDays;
	return remainder ? addDays(first, need.intervalDays - remainder) : first;
}

/** A planning period covers at most 93 calendar days, including both endpoints. */
export function visitNeedDays(need: Period & Pick<VisitNeed, 'weekdays'>): string[] {
	const span = (Date.parse(need.endsOn) - Date.parse(need.startsOn)) / 86400000;
	if (!Number.isInteger(span) || span < 0 || span > 92) return [];
	if (need.intervalDays != null) {
		if (need.intervalDays !== 2 || need.weekdays.length) return [];
		const step = need.intervalDays;
		return Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => addDays(need.startsOn, i * step));
	}
	const days: string[] = [];
	for (let offset = 0; offset <= span; offset++) {
		const day = addDays(need.startsOn, offset);
		if (need.weekdays.includes(isoWeekday(day))) days.push(day);
	}
	return days;
}
