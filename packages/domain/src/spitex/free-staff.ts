import { startOfWeek } from '../shared/dates.ts';
import { shiftDate } from '../shared/swiss-holidays.ts';
import { calendarDateIn, zonedDays } from '../shared/zoned-day.ts';
import { teamCapacity, type CapacityBooking, type CapacityPlan } from './spitex-capacity.ts';
import { changeReserve, type ReserveSnapshot } from './spitex-reserve.ts';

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

/**
 * Who can take the whole visit within confirmed hours. Only an unbroken chain of free intervals covers it, even across
 * midnight, and every week it touches needs its own confirmation.
 */
export function freeStaff(
	current: ReserveSnapshot,
	period: Period,
	plans: readonly CapacityPlan[],
	bookings: readonly CapacityBooking[],
): string[] {
	const candidates = new Map<string, { coveredUntil: number; weeks: number }>();
	for (const week of plans) {
		for (const { userId, revision, days } of teamCapacity(week, bookings)) {
			if (!revision) continue;
			let candidate = candidates.get(userId);
			if (!candidate) {
				if (!changeReserve(current, { action: 'claim', revision: current.revision, userId }).ok) continue;
				candidate = { coveredUntil: period.start, weeks: 0 };
				candidates.set(userId, candidate);
			}
			candidate.weeks++;
			for (const day of days) {
				if (day.date < period.first || day.date > period.last) continue;
				for (const slot of day.free) {
					if (slot.start <= candidate.coveredUntil) candidate.coveredUntil = Math.max(candidate.coveredUntil, slot.end);
				}
			}
		}
	}
	return [...candidates]
		.filter(
			([, { coveredUntil, weeks }]) =>
				period.start < period.end && coveredUntil >= period.end && weeks === plans.length,
		)
		.map(([userId]) => userId);
}
