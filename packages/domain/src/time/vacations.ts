import type { UserId, VacationRequestId } from '../shared/ids.ts';
import type { TenantOwned, CalendarDate, Timestamp } from '../shared/records.ts';
import { shiftDate, swissCantons, swissPublicHolidays } from '../shared/swiss-holidays.ts';
import { isoWeekday, startOfWeek } from '../shared/dates.ts';
import { zonedDays } from '../shared/zoned-day.ts';

export const vacationStatuses = ['pending', 'approved', 'rejected', 'withdrawn', 'cancelled'] as const;
export type VacationStatus = (typeof vacationStatuses)[number];
export type VacationPeriod = { startsOn: CalendarDate; endsOn: CalendarDate; startsPm: boolean; endsAm: boolean };
export type VacationRequest = TenantOwned<VacationRequestId> &
	VacationPeriod & {
		userId: UserId;
		note: string;
		status: VacationStatus;
		reason: string;
		decidedBy: UserId | null;
		decidedAt: Timestamp | null;
	};
type Account = { year: number; canton: string | null; employedFrom?: string | null; employedUntil?: string | null };
export function vacationPart(period: VacationPeriod, date: string) {
	if (date === period.startsOn && period.startsPm) return 'pm';
	if (date === period.endsOn && period.endsAm) return 'am';
	return 'full';
}

/** No timestamps in leave arithmetic. The endpoints and the year of each working day are inclusive. */
export function vacationDates(period: VacationPeriod, accounts: readonly Account[]) {
	const days: { date: string; half: boolean }[] = [];
	const holidays = new Set<string>();
	const fallback = accounts.filter((a) => a.canton).sort((a, b) => b.year - a.year)[0]?.canton;
	if (
		period.startsOn > period.endsOn ||
		(period.startsOn === period.endsOn && period.startsPm && period.endsAm) ||
		!(Date.parse(period.endsOn) - Date.parse(period.startsOn) <= 365 * 86400000)
	)
		return days;
	for (let year = Number(period.startsOn.slice(0, 4)); year <= Number(period.endsOn.slice(0, 4)); year++) {
		const a = accounts.find((x) => x.year === year);
		const first = period.startsOn > year + '-01-01' ? period.startsOn : year + '-01-01';
		const last = period.endsOn < year + '-12-31' ? period.endsOn : year + '-12-31';
		if ((a?.employedFrom && first < a.employedFrom) || (a?.employedUntil && last > a.employedUntil)) return [];
		const canton = swissCantons.find((c) => c === (a?.canton ?? fallback));
		if (canton) for (const h of swissPublicHolidays(canton, year)) holidays.add(h.date);
	}
	for (let date = period.startsOn; date <= period.endsOn; date = shiftDate(date, 1)) {
		if (isoWeekday(date) <= 5 && !holidays.has(date)) days.push({ date, half: vacationPart(period, date) !== 'full' });
	}
	return days;
}

export function vacationConflict(
	days: readonly { date: string; half: boolean }[],
	existing: readonly { date: string; kind: string }[],
	weeks: readonly { weekStart: string }[],
	blocks: readonly { date: string }[],
) {
	if (!days.length) return 'error.ws.vacation.empty';
	const locked = new Set(weeks.map((w) => w.weekStart));
	const worked = new Set(blocks.map((b) => b.date));
	const byDate = Map.groupBy(existing, (d) => d.date);
	for (const { date, half } of days) {
		if (locked.has(startOfWeek(date))) return 'error.ws.time.week_locked';
		const rows = byDate.get(date) ?? [];
		if (rows.length > 1 || rows.some((d) => d.kind !== 'work') || (!half && worked.has(date)))
			return 'error.ws.vacation.occupied';
	}
	return null;
}

export function vacationInterval(period: VacationPeriod, timeZone = 'Europe/Zurich') {
	const local = zonedDays(timeZone);
	return {
		start: local(period.startsOn).boundary(period.startsPm ? 720 : 0, false),
		end: local(period.endsOn).boundary(period.endsAm ? 720 : 1440, false),
	};
}

export function vacationBusy(rows: readonly (VacationPeriod & { userId: string; status: string })[]) {
	return rows
		.filter((row) => row.status === 'approved')
		.map((row) => {
			const { start, end } = vacationInterval(row);
			return { assigneeId: row.userId, startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString() };
		});
}
