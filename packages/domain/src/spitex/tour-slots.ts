import type { Appointment } from '../calendar/appointments.ts';
import { planAssignments } from '../calendar/assignment-plan.ts';
import { timeToMinutes } from '../shared/dates.ts';
import type { UserId } from '../shared/ids.ts';
import { shiftDate } from '../shared/swiss-holidays.ts';
import { calendarDatesIn, wallMinutesIn, zonedDays } from '../shared/zoned-day.ts';
import { teamCapacity, type CapacityBooking, type CapacityPlan, type Slot } from './spitex-capacity.ts';

export type TourPerson = {
	userId: string;
	/** Whether working hours were confirmed for the week of this day; without them the whole day counts as free. */
	confirmed: boolean;
	free: Slot[];
};
export type TourDay = { date: string; timeZone: string; people: TourPerson[] };
export type TourVisit = Pick<Appointment, 'id' | 'start' | 'end' | 'durationOnly' | 'arrivalWindow' | 'revision'>;
export type Placement = {
	visitId: string;
	revision: number;
	userId: string;
	minutes: number;
	start: string;
	end: string;
	outside: boolean;
};

/** Only expose free intervals. A missing confirmation keeps manual planning available;
 * a confirmed empty week, in contrast, explicitly closes all its days. */
export function tourDay(date: string, plans: CapacityPlan[], bookings: CapacityBooking[]): TourDay {
	const free = new Map<string, Slot[]>();
	const confirmed = new Set<string>();
	for (const plan of plans) {
		for (const person of plan.people)
			if (person.revision && person.days.some((day) => day.date === date)) confirmed.add(person.userId);
		const people = plan.people.map((p) =>
			p.revision ? p : { ...p, windows: p.days.map((_, i) => ({ weekday: i + 1, startMinute: 0, endMinute: 1440 })) },
		);
		for (const person of teamCapacity({ ...plan, people }, bookings)) {
			const list = free.get(person.userId) ?? [];
			for (const day of person.days) {
				if (day.date !== date && day.date !== shiftDate(date, 1)) continue;
				for (const slot of day.free) {
					const last = list.at(-1);
					if (last && last.end === slot.start) last.end = slot.end;
					else list.push({ ...slot });
				}
			}
			free.set(person.userId, list);
		}
	}
	return {
		date,
		timeZone: plans[0].timeZone,
		people: Array.from(free, ([userId, free]) => ({ userId, confirmed: confirmed.has(userId), free })),
	};
}

export function selectable(v: {
	status: string;
	assigneeId: string | null;
	reserveState?: string | null;
	billedInvoiceId: string | null;
}) {
	return !v.assigneeId && !v.reserveState && !v.billedInvoiceId && v.status !== 'cancelled' && v.status !== 'done';
}

/** Choose the treatment before testing capacity. A busy morning never silently becomes an evening visit. */
export function nearestVisit<T extends TourVisit>(visits: readonly T[], target: number, zone: string) {
	const minutesAt = wallMinutesIn(zone);
	return visits
		.map((visit) => {
			const planned = minutesAt(visit.start);
			const window = visit.arrivalWindow;
			const distance = visit.durationOnly
				? Infinity
				: window
					? Math.max(0, timeToMinutes(window.from) - target, target - timeToMinutes(window.to))
					: Math.abs(planned - target);
			return { visit, planned, distance };
		})
		.sort((a, b) =>
			a.visit.durationOnly && b.visit.durationOnly
				? 0
				: a.distance - b.distance ||
					Math.abs(a.planned - target) - Math.abs(b.planned - target) ||
					a.planned - b.planned ||
					a.visit.id.localeCompare(b.visit.id),
		)[0];
}

function placement(visit: TourVisit, userId: string, target: number, start: number, end: number): Placement {
	const window = visit.arrivalWindow;
	const from = window ? timeToMinutes(window.from) : 0,
		to = window ? timeToMinutes(window.to) : 1439;

	return {
		visitId: visit.id,
		revision: visit.revision,
		userId,
		minutes: target,
		start: new Date(start).toISOString(),
		end: new Date(end).toISOString(),
		outside: target < from || target > to,
	};
}

/** Apply the office date and arrival windows used by the write-side placement check. */
export function plannedPlacements(
	open: readonly (TourVisit & Pick<Appointment, 'status' | 'assigneeId' | 'reserveState' | 'billedInvoiceId'>)[],
	visits: readonly Pick<Appointment, 'start' | 'end' | 'status' | 'assigneeId'>[],
	staff: readonly UserId[],
	day: TourDay,
): Placement[] {
	const dateOf = calendarDatesIn(day.timeZone);
	const minuteOf = wallMinutesIn(day.timeZone);
	const eligible = open.filter((visit) => selectable(visit) && dateOf(visit.start) === day.date);
	return planAssignments(eligible, visits, staff, day.date, day.people, day.timeZone).map(
		({ visit, assigneeId, start }) => {
			const instant = Date.parse(start);
			const duration = Date.parse(visit.end) - Date.parse(visit.start);
			return placement(visit, assigneeId, minuteOf(start), instant, instant + duration);
		},
	);
}

export function findPlacement(
	visits: readonly TourVisit[],
	target: number,
	userId: string,
	day: TourDay,
): Placement | null {
	const choice = nearestVisit(visits, target, day.timeZone);
	const free = day.people.find((p) => p.userId === userId)?.free;
	if (!choice || !free?.length) return null;
	const { visit } = choice;
	const duration = Date.parse(visit.end) - Date.parse(visit.start);
	const local = zonedDays(day.timeZone)(day.date);
	// A preferred arrival is advisory. Never move the user to another slot silently.
	if (!Number.isInteger(target) || target < 0 || target >= 1440 || duration <= 0) return null;
	for (const start of local.instants(target)) {
		const end = start + duration;
		if (free.some((s) => s.start <= start && s.end >= end)) return placement(visit, userId, target, start, end);
	}
	return null;
}

/** Recheck the complete preview against current availability before assigning a visit. */
export function matchesPlacement(actual: Placement | null, expected: Placement): actual is Placement {
	return (
		!!actual &&
		actual.visitId === expected.visitId &&
		actual.revision === expected.revision &&
		actual.userId === expected.userId &&
		actual.start === expected.start &&
		actual.end === expected.end &&
		actual.minutes === expected.minutes &&
		actual.outside === expected.outside
	);
}
