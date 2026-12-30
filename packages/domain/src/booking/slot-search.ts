import { shiftDate } from '../shared/swiss-holidays.ts';
import type { AvailabilityInput, DayAvailabilitySummary, PublicTimeSlot } from './booking.ts';
import { localDay, publicClosure, staffHours, zurichDate, type Block } from './opening-hours.ts';
import { bufferedWindow, minute, intersects } from './time-window.ts';

function staffSchedule(input: AvailabilityInput, requested?: string) {
	const rules = Map.groupBy(input.rules, (r) => r.userId);
	const bookings = Map.groupBy(
		input.busy.filter((b) => b.status !== 'cancelled'),
		(b) => b.assigneeId,
	);
	return [...new Set(input.assigneeIds)]
		.filter((id) => !requested || requested === id)
		.sort()
		.map((userId) => ({
			userId,
			rules: rules.get(userId) ?? [],
			busy: (bookings.get(userId) ?? []).map((b) => ({ start: Date.parse(b.startsAt), end: Date.parse(b.endsAt) })),
		}));
}

type Search = { first: number; step: number; type: AvailabilityInput['type'] };
type Staff = ReturnType<typeof staffSchedule>[number];

function collectSlots(
	slots: Map<number, PublicTimeSlot>,
	local: ReturnType<typeof localDay>,
	block: Block,
	staff: Staff,
	search: Search,
) {
	const blockStart = local.boundary(block.startMinute, false);
	const blockEnd = local.boundary(block.endMinute, true);
	for (let wall = block.startMinute; wall < block.endMinute; wall += search.step) {
		// A minute in Zurich can occur twice in autumn and be absent in spring.
		for (const start of local.instants(wall)) {
			if (start < search.first || slots.has(start)) continue;
			const end = start + search.type.durationMinutes * minute;
			const window = bufferedWindow(start, end, search.type);
			if (window.start < blockStart || window.end > blockEnd) continue;
			if (staff.busy.some((b) => intersects(window.start, window.end, b.start, b.end))) continue;
			slots.set(start, {
				assigneeId: staff.userId,
				startsAt: new Date(start).toISOString(),
				endsAt: new Date(end).toISOString(),
				period: wall < 720 ? 'morning' : wall < 900 ? 'midday' : 'evening',
			});
		}
	}
}

/** Index the submitted snapshot once. Separate requests may have new holds or absences. */
export function slotSearch(input: AvailabilityInput, requested?: string) {
	const today = zurichDate(input.now);
	const horizon = shiftDate(today, input.settings.maxHorizonDays);
	const schedule = staffSchedule(input, requested);
	const closure = publicClosure(input.settings);
	const search = {
		first: Date.parse(input.now) + input.settings.minNoticeMinutes * minute,
		step: input.settings.slotStepMinutes,
		type: input.type,
	};

	function day(date: string): DayAvailabilitySummary {
		const overrides = input.overrides.filter((o) => o.startsOn <= date && date <= o.endsOn);
		const closed = closure(date, overrides);
		if (closed) return closed;
		const local = localDay(date);
		const available = date >= today && date <= horizon;
		const slots = new Map<number, PublicTimeSlot>();
		let open = false;
		for (const staff of schedule) {
			const blocks = staffHours(staff.rules, date, local.weekday, overrides, staff.userId);
			if (!blocks.length) continue;
			open = true;
			if (!available) continue;
			for (const block of blocks) collectSlots(slots, local, block, staff, search);
		}
		return {
			date,
			reasonLabel: null,
			status: slotStatus(open, slots.size),
			slots: [...slots.values()].sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
		};
	}
	return { day, today, horizon };
}

function slotStatus(open: boolean, count: number): DayAvailabilitySummary['status'] {
	if (!open) return 'closed';
	if (!count) return 'full';
	return count >= 4 ? 'good' : 'limited';
}
