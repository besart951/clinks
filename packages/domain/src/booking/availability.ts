import { shiftDate } from '../shared/swiss-holidays.ts';
import type {
	AvailabilityInput,
	DayAvailabilitySummary,
	PublicBookingState,
	PublicTimeSlot,
	SeriesSuggestion,
} from './booking.ts';
import { zurichDate } from './opening-hours.ts';
import { slotSearch } from './slot-search.ts';

export { detectOverrideConflicts, zurichDate } from './opening-hours.ts';
export function computeDaySlots(input: AvailabilityInput, date: string, assigneeId?: string) {
	return slotSearch(input, assigneeId).day(date);
}
export function computeMonthAvailability(
	input: AvailabilityInput,
	month: string,
	assigneeId?: string,
): PublicBookingState {
	const { day, today, horizon } = slotSearch(input, assigneeId);
	const days: DayAvailabilitySummary[] = [];
	let date = month + '-01';
	while (date.startsWith(month)) {
		days.push(day(date));
		date = shiftDate(date, 1);
	}
	let next = days.find((day) => day.slots.length)?.date ?? null;
	if (date < today) date = today;
	while (!next && date <= horizon) {
		if (day(date).slots.length) next = date;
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
		wall = timeFormat.format(new Date(first.startsAt));
	const { day, horizon } = slotSearch(input, first.assigneeId);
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
			const slots = day(date).slots;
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
