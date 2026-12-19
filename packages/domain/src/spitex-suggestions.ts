import { teamCapacity, type CapacityBooking, type CapacityPlan } from './spitex-capacity.ts';
import { calendarDateIn } from './spitex-release.ts';
import { changeReserve, type ReserveSnapshot } from './spitex-reserve.ts';
import { startOfWeek } from './dates.ts';
import { shiftDate } from './swiss-holidays.ts';
import { zonedDays } from './zoned-day.ts';

export interface Suggestion {
	userId: string;
	/** Already planned minutes on the local day(s) of the visit, before assignment. */
	planned: number;
	/** One revision per affected week, in chronological order. */
	windowRevisions: number[];
}

export function visitPeriod(start: string, end: string, timeZone: string) {
	const first = calendarDateIn(start, timeZone);
	// A visit ending at midnight requires no confirmation for the next day.
	const last = calendarDateIn(new Date(Date.parse(end) - 1).toISOString(), timeZone);
	const local = zonedDays(timeZone);
	return {
		first,
		last,
		from: local(first).boundary(0, false),
		to: local(last).boundary(1440, false),
		start: Date.parse(start),
		end: Date.parse(end),
	};
}
type Period = ReturnType<typeof visitPeriod>;

export function* visitWeeks(period: Period) {
	for (let week = startOfWeek(period.first); week <= period.last; week = shiftDate(week, 7)) yield week;
}

/** Only an unbroken chain of free intervals can cover the original visit, even across midnight. */
export function suggestStaff(
	current: ReserveSnapshot,
	period: Period,
	plans: readonly CapacityPlan[],
	bookings: readonly CapacityBooking[],
): Suggestion[] {
	const candidates = new Map<string, Suggestion & { coveredUntil: number }>();
	for (const week of plans) {
		for (const person of teamCapacity(week, bookings)) {
			const { userId, revision } = person;
			if (!revision) continue;
			let candidate = candidates.get(userId);
			if (!candidate) {
				if (!changeReserve(current, { action: 'claim', revision: current.revision, userId }).ok) continue;
				candidate = { userId, planned: 0, coveredUntil: period.start, windowRevisions: [] };
				candidates.set(userId, candidate);
			}
			candidate.windowRevisions.push(revision);
			for (const day of person.days) {
				if (day.date < period.first || day.date > period.last) continue;
				candidate.planned += day.planned;
				for (const slot of day.free) {
					if (slot.start <= candidate.coveredUntil) candidate.coveredUntil = Math.max(candidate.coveredUntil, slot.end);
				}
			}
		}
	}
	return [...candidates.values()]
		.filter(
			(person) =>
				period.start < period.end &&
				person.coveredUntil >= period.end &&
				person.windowRevisions.length === plans.length,
		)
		.map(({ userId, planned, windowRevisions }) => ({ userId, planned, windowRevisions }))
		.sort((a, b) => a.planned - b.planned || a.userId.localeCompare(b.userId));
}

export function matchesSuggestion(
	candidates: readonly Suggestion[],
	selection: Pick<Suggestion, 'userId' | 'windowRevisions'>,
) {
	const candidate = candidates.find((c) => c.userId === selection.userId);
	return (
		candidate !== undefined &&
		candidate.windowRevisions.length === selection.windowRevisions.length &&
		candidate.windowRevisions.every((revision, i) => selection.windowRevisions[i] === revision)
	);
}
