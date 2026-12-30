import { shiftDate, swissPublicHolidays } from '../shared/swiss-holidays.ts';
import { zonedDays } from '../shared/zoned-day.ts';
import type {
	AvailabilityInput,
	AvailabilityOverride,
	AvailabilityRule,
	BusyInterval,
	DayAvailabilitySummary,
	OverrideConflict,
} from './booking.ts';
import { intersects } from './time-window.ts';
const dates = new Intl.DateTimeFormat('sv-SE', {
	timeZone: 'Europe/Zurich',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
});
export const localDay = zonedDays('Europe/Zurich');
export function zurichDate(instant: string | number): string {
	return dates.format(new Date(instant));
}
export type Block = { startMinute: number; endMinute: number };
function activeRule(rule: AvailabilityRule, date: string, weekday: number) {
	return (
		rule.bookableOnline &&
		rule.weekday === weekday &&
		(!rule.validFrom || rule.validFrom <= date) &&
		(!rule.validUntil || date <= rule.validUntil)
	);
}
const asBlock = (o: AvailabilityOverride): Block => ({
	startMinute: o.startMinute ?? 0,
	endMinute: o.endMinute ?? 1440,
});
function openingHours(normal: Block[], overrides: AvailabilityOverride[]): Block[] {
	const custom = overrides.filter((o) => o.kind === 'custom_hours');
	let blocks = custom.length ? custom.map(asBlock) : normal;
	for (const closure of overrides.filter((o) => o.kind !== 'custom_hours').map(asBlock)) {
		blocks = blocks.flatMap((block) => {
			if (!intersects(block.startMinute, block.endMinute, closure.startMinute, closure.endMinute)) return [block];
			const pieces: Block[] = [];
			if (block.startMinute < closure.startMinute)
				pieces.push({ startMinute: block.startMinute, endMinute: closure.startMinute });
			if (block.endMinute > closure.endMinute)
				pieces.push({ startMinute: closure.endMinute, endMinute: block.endMinute });
			return pieces;
		});
	}
	return blocks;
}

export function staffHours(
	rules: readonly AvailabilityRule[],
	date: string,
	weekday: number,
	overrides: readonly AvailabilityOverride[],
	userId: string,
) {
	return openingHours(
		rules.filter((rule) => activeRule(rule, date, weekday)),
		overrides.filter((o) => o.userId === null || o.userId === userId),
	);
}

/** Only closures of the entire practice may disclose their reason in the public calendar. */
export function publicClosure(settings: AvailabilityInput['settings']) {
	const { canton, autoBlockCantonHolidays } = settings;
	const years = new Map<number, ReturnType<typeof swissPublicHolidays>>();
	return (date: string, overrides: readonly AvailabilityOverride[]): DayAvailabilitySummary | null => {
		for (const o of overrides) {
			if (o.userId !== null || o.startMinute !== null) continue;
			if (o.kind === 'public_holiday' || o.kind === 'practice_holiday')
				return { date, status: o.kind, reasonLabel: o.label, slots: [] };
		}
		if (!autoBlockCantonHolidays || !canton) return null;
		const year = Number(date.slice(0, 4));
		let holidays = years.get(year);
		if (!holidays) {
			holidays = swissPublicHolidays(canton, year);
			years.set(year, holidays);
		}
		const holiday = holidays.find((h) => h.date === date);
		return holiday ? { date, status: 'public_holiday', reasonLabel: holiday.label, slots: [] } : null;
	};
}

export function detectOverrideConflicts(
	override: AvailabilityOverride,
	appointments: readonly (BusyInterval & { id: string; patientName: string })[],
): OverrideConflict[] {
	const blocked = asBlock(override);
	return appointments
		.filter((a) => {
			if (a.status === 'cancelled' || (override.userId !== null && a.assigneeId !== override.userId)) return false;
			const start = Date.parse(a.startsAt),
				end = Date.parse(a.endsAt);
			const stop = zurichDate(end - 1) < override.endsOn ? zurichDate(end - 1) : override.endsOn;
			for (
				let date = zurichDate(start) > override.startsOn ? zurichDate(start) : override.startsOn;
				date <= stop;
				date = shiftDate(date, 1)
			) {
				const local = localDay(date);
				const begin = local.boundary(blocked.startMinute, false),
					finish = local.boundary(blocked.endMinute, true);
				if (override.kind === 'custom_hours') {
					const dayStart = local.instants(0)[0],
						dayEnd = local.instants(1440)[0];
					if (intersects(start, end, dayStart, begin) || intersects(start, end, finish, dayEnd)) return true;
				} else if (intersects(start, end, begin, finish)) return true;
			}
			return false;
		})
		.map((a) => ({ appointmentId: a.id, startsAt: a.startsAt, patientName: a.patientName }));
}
