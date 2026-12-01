import type {
	AvailabilityInput,
	AvailabilityOverride,
	AvailabilityRule,
	BusyInterval,
	DayAvailabilitySummary,
	OverrideConflict,
	PublicBookingState,
	PublicTimeSlot,
	SeriesSuggestion,
} from './booking.ts';
import { shiftDate, swissPublicHolidays } from './swiss-holidays.ts';

const minute = 60000;
const dates = new Intl.DateTimeFormat('sv-SE', {
	timeZone: 'Europe/Zurich',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
});
const offsets = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Zurich', timeZoneName: 'shortOffset' });
function offsetAt(ms: number): number {
	const part = offsets.formatToParts(ms).find((p) => p.type === 'timeZoneName')!.value;
	const match = /^GMT([+-])(\d+)(?::(\d+))?$/.exec(part);
	return match ? (match[1] === '+' ? 1 : -1) * (Number(match[2]) * 60 + Number(match[3] ?? 0)) * minute : 0;
}
export function zurichDate(instant: string | number): string {
	return dates.format(new Date(instant));
}
type Block = { startMinute: number; endMinute: number };
function intersects(a: number, b: number, c: number, d: number) {
	return a < d && c < b;
}
function localDay(date: string) {
	const utc = Date.parse(date + 'T00:00Z'),
		early = offsetAt(utc - 12 * 60 * minute),
		late = offsetAt(utc + 16 * 60 * minute);
	// On a clock change one wall-clock minute can name two instants, or none.
	function instants(wallMinute: number): number[] {
		const wall = utc + wallMinute * minute;
		if (early === late) return [wall - early];
		return [early, late].filter((offset) => offsetAt(wall - offset) === offset).map((offset) => wall - offset);
	}
	function boundary(wallMinute: number, latest: boolean) {
		let options = instants(wallMinute);
		// Advance a boundary inside the spring gap to the first actual instant.
		while (!options.length) options = instants(++wallMinute);
		return latest ? Math.max(...options) : Math.min(...options);
	}
	return { instants, boundary, weekday: new Date(utc).getUTCDay() || 7 };
}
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
function findSlots(input: AvailabilityInput, date: string, requested?: string): DayAvailabilitySummary {
	const result: DayAvailabilitySummary = { date, status: 'closed', reasonLabel: null, slots: [] };
	const local = localDay(date);
	const overrides = input.overrides.filter((o) => o.startsOn <= date && date <= o.endsOn);
	const closure = overrides.find(
		(o) =>
			o.userId === null && o.startMinute === null && (o.kind === 'public_holiday' || o.kind === 'practice_holiday'),
	);
	if (closure && (closure.kind === 'public_holiday' || closure.kind === 'practice_holiday'))
		return { ...result, status: closure.kind, reasonLabel: closure.label };
	const holiday =
		input.settings.autoBlockCantonHolidays &&
		input.settings.canton &&
		swissPublicHolidays(input.settings.canton, Number(date.slice(0, 4))).find((h) => h.date === date);
	if (holiday) return { ...result, status: 'public_holiday', reasonLabel: holiday.label };
	const slots = new Map<number, PublicTimeSlot>(),
		today = zurichDate(input.now);
	const allowedDate = date >= today && date <= shiftDate(today, input.settings.maxHorizonDays);
	const { durationMinutes, bufferAfterMinutes, bufferBeforeMinutes } = input.type;
	const first = Date.parse(input.now) + input.settings.minNoticeMinutes * minute;
	for (const userId of [...new Set(input.assigneeIds)].sort()) {
		if (requested && requested !== userId) continue;
		const rules = input.rules.filter((r) => r.userId === userId && activeRule(r, date, local.weekday));
		const blocks = openingHours(
			rules,
			overrides.filter((o) => o.userId === null || o.userId === userId),
		);
		if (blocks.length) result.status = 'full';
		if (!allowedDate) continue;
		const busy = input.busy
			.filter((a) => a.assigneeId === userId && a.status !== 'cancelled')
			.map((a) => [Date.parse(a.startsAt), Date.parse(a.endsAt)]);
		for (const block of blocks) {
			const blockStart = local.boundary(block.startMinute, false),
				blockEnd = local.boundary(block.endMinute, true);
			for (let wall = block.startMinute; wall < block.endMinute; wall += input.settings.slotStepMinutes) {
				for (const start of local.instants(wall)) {
					const a = start - bufferBeforeMinutes * minute,
						end = start + durationMinutes * minute,
						b = end + bufferAfterMinutes * minute;
					if (
						start < first ||
						a < blockStart ||
						b > blockEnd ||
						slots.has(start) ||
						busy.some(([s, e]) => intersects(a, b, s, e))
					)
						continue;
					slots.set(start, {
						assigneeId: userId,
						startsAt: new Date(start).toISOString(),
						endsAt: new Date(end).toISOString(),
						period: wall < 720 ? 'morning' : wall < 900 ? 'midday' : 'evening',
					});
				}
			}
		}
	}
	result.slots = [...slots.values()].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
	if (slots.size) result.status = slots.size >= 4 ? 'good' : 'limited';
	return result;
}
export function computeDaySlots(input: AvailabilityInput, date: string, assigneeId?: string) {
	return findSlots(input, date, assigneeId);
}
export function computeMonthAvailability(
	input: AvailabilityInput,
	month: string,
	assigneeId?: string,
): PublicBookingState {
	const days: DayAvailabilitySummary[] = [];
	let date = month + '-01';
	while (date.startsWith(month)) {
		days.push(findSlots(input, date, assigneeId));
		date = shiftDate(date, 1);
	}
	let next = days.find((day) => day.slots.length)?.date ?? null;
	const horizon = shiftDate(zurichDate(input.now), input.settings.maxHorizonDays);
	if (date < zurichDate(input.now)) date = zurichDate(input.now);
	while (!next && date <= horizon) {
		if (findSlots(input, date, assigneeId).slots.length) next = date;
		date = shiftDate(date, 1);
	}
	return { days, nextAvailableDate: next };
}
const timeFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Zurich', hour: '2-digit', minute: '2-digit' });
export function suggestSeriesSlots(
	input: AvailabilityInput,
	first: Pick<PublicTimeSlot, 'assigneeId' | 'startsAt'>,
	rhythm: 'weekly' | 'biweekly',
	count: number,
): SeriesSuggestion[] {
	if (!input.type.allowSeries || count < 2 || count > input.type.maxSeriesCount || !Number.isInteger(count)) return [];
	const start = zurichDate(first.startsAt),
		wall = timeFormat.format(new Date(first.startsAt)),
		horizon = shiftDate(zurichDate(input.now), input.settings.maxHorizonDays);
	const suggestions: SeriesSuggestion[] = [];
	for (let index = 0; index < count; index++) {
		const target = shiftDate(start, rhythm === 'weekly' ? index * 7 : Math.floor(index * 3.5));
		const previous = suggestions.at(-1);
		let date =
			previous && zurichDate(previous.slot.startsAt) >= target
				? shiftDate(zurichDate(previous.slot.startsAt), 1)
				: target;
		let selected: PublicTimeSlot | undefined;
		while (!selected && date <= horizon) {
			const slots = findSlots(input, date, first.assigneeId).slots;
			selected =
				(index === 0 ? slots.find((s) => Date.parse(s.startsAt) === Date.parse(first.startsAt)) : undefined) ??
				slots.find((s) => timeFormat.format(new Date(s.startsAt)) === wall) ??
				slots[0];
			if (!selected) date = shiftDate(date, 1);
		}
		if (!selected) break;
		suggestions.push({
			requestedDate: target,
			alternative: date !== target || timeFormat.format(new Date(selected.startsAt)) !== wall,
			slot: selected,
		});
	}
	return suggestions;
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
