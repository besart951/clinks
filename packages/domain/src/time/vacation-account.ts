import type { CalendarDate } from '../shared/records.ts';
import { isoWeekday } from '../shared/dates.ts';
import { defaultVacationTenths, type WorkAccount, type WorkDay } from './work-schedule.ts';

/** Only an explicitly shortened employment year is prorated. Existing annual grants keep their precision. */
export function vacationGrant(
	year: number,
	annualTenths: number,
	from?: CalendarDate | null,
	until?: CalendarDate | null,
) {
	const jan = Date.UTC(year, 0, 1),
		next = Date.UTC(year + 1, 0, 1);
	const first = from ? Math.max(jan, Date.parse(from)) : jan;
	const end = until ? Math.min(next, Date.parse(until) + 86400000) : next;
	if (first === jan && end === next) return annualTenths;
	return 5 * Math.round((annualTenths * Math.max(0, end - first)) / (5 * (next - jan)));
}

export type VacationAccount = { entitlement: number; carryover: number; taken: number; planned: number; left: number };

/**
 * Vacation in days: what was taken before today and what is planned from today, counting weekdays only and half
 * days as 0.5; what is left is entitlement plus carry-over minus both.
 */
export function vacationAccount(
	days: readonly Pick<WorkDay, 'date' | 'kind' | 'half'>[],
	account:
		Pick<WorkAccount, 'vacationTenths' | 'carryoverVacationTenths' | 'employedFrom' | 'employedUntil'> | undefined,
	year: number,
	today: CalendarDate,
): VacationAccount {
	let taken = 0,
		planned = 0;
	for (const day of days) {
		if (day.kind !== 'vacation' || !day.date.startsWith(`${year}-`) || isoWeekday(day.date) > 5) continue;
		const amount = day.half ? 5 : 10;
		if (day.date < today) taken += amount;
		else planned += amount;
	}
	const entitlement = vacationGrant(
		year,
		account?.vacationTenths ?? defaultVacationTenths,
		account?.employedFrom,
		account?.employedUntil,
	);
	const carryover = account?.carryoverVacationTenths ?? 0;
	return {
		entitlement: entitlement / 10,
		carryover: carryover / 10,
		taken: taken / 10,
		planned: planned / 10,
		left: (entitlement + carryover - taken - planned) / 10,
	};
}
