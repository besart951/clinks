import type { Appointment } from './appointments.ts';
import { timeToMinutes } from './dates.ts';
import { teamCapacity, type CapacityBooking, type CapacityPlan, type Slot } from './spitex-capacity.ts';
import { shiftDate } from './swiss-holidays.ts';
import { zonedDays } from './zoned-day.ts';

export type TourDay = { date: string; timeZone: string; people: { userId: string; free: Slot[] }[] };
export type TourVisit = Pick<Appointment, 'id' | 'start' | 'end' | 'arrivalWindow' | 'revision'>;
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
	for (const plan of plans) {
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
	return { date, timeZone: plans[0].timeZone, people: Array.from(free, ([userId, free]) => ({ userId, free })) };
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
	const clock = new Intl.DateTimeFormat('en-GB', {
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
		timeZone: zone,
	});
	return visits
		.map((visit) => {
			const planned = timeToMinutes(clock.format(new Date(visit.start)));
			const window = visit.arrivalWindow;
			const distance = window
				? Math.max(0, timeToMinutes(window.from) - target, target - timeToMinutes(window.to))
				: Math.abs(planned - target);
			return { visit, planned, distance };
		})
		.sort(
			(a, b) =>
				a.distance - b.distance ||
				Math.abs(a.planned - target) - Math.abs(b.planned - target) ||
				a.planned - b.planned ||
				a.visit.id.localeCompare(b.visit.id),
		)[0];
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
	const { visit, planned } = choice;
	const duration = Date.parse(visit.end) - Date.parse(visit.start);
	const window = visit.arrivalWindow;
	const from = window ? timeToMinutes(window.from) : 0,
		to = window ? timeToMinutes(window.to) : 1439;
	const local = zonedDays(day.timeZone)(day.date);
	const options = new Set([target, planned, from, to]);
	for (let m = 0; m < 1440; m += 5) options.add(m);
	const outside = (m: number) => m < from || m > to;
	const sorted = [...options]
		.filter((m) => m >= 0 && m < 1440)
		.sort(
			(a, b) =>
				Number(outside(a)) - Number(outside(b)) ||
				Math.abs(a - target) - Math.abs(b - target) ||
				Math.abs(a - planned) - Math.abs(b - planned) ||
				a - b,
		);
	for (const minutes of sorted) {
		for (const start of local.instants(minutes)) {
			const end = start + duration;
			if (free.some((s) => s.start <= start && s.end >= end))
				return {
					visitId: visit.id,
					revision: visit.revision,
					userId,
					minutes,
					start: new Date(start).toISOString(),
					end: new Date(end).toISOString(),
					outside: outside(minutes),
				};
		}
	}
	return null;
}
