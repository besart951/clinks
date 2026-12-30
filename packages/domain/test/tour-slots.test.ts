import { it, expect } from 'vitest';
import {
	plannedPlacements,
	matchesPlacement,
	findPlacement,
	nearestVisit,
	tourDay,
	type TourVisit,
	type TourDay,
} from '../src/spitex/tour-slots.ts';
import { dutyDays } from '../src/spitex/spitex-capacity.ts';
import { withinArrivalWindow } from '../src/calendar/scheduling.ts';
import { newId, type UserId } from '../src/shared/ids.ts';
const timeZone = 'Europe/Zurich',
	date = '2027-01-01';
const at = (clock: string) => date + 'T' + clock + ':00+01:00';
const morning: TourVisit = {
	id: newId(),
	revision: 1,
	start: at('08:00'),
	end: at('08:30'),
	arrivalWindow: { from: '07:30', to: '08:30' },
};
const evening: TourVisit = {
	id: newId(),
	revision: 1,
	start: at('18:00'),
	end: at('19:00'),
	arrivalWindow: { from: '17:00', to: '19:00' },
};
const day = (...slots: string[][]): TourDay => ({
	date,
	timeZone,
	people: [
		{
			userId: 'u',
			confirmed: true,
			free: slots.map(([a, b]) => ({ start: Date.parse(at(a)), end: Date.parse(at(b)) })),
		},
	],
});
it('chooses the closest treatment independently of availability, or keeps a specific selection', () => {
	expect(nearestVisit([morning, evening], 1030, timeZone).visit.id).toBe(evening.id);
	expect(nearestVisit([morning, evening], 765, timeZone).visit.id).toBe(morning.id);
	expect(findPlacement([morning, evening], 490, 'u', day(['17:00', '20:00']))).toBeNull();
	expect(findPlacement([morning], 1080, 'u', day(['07:30', '20:00']))).toMatchObject({ minutes: 1080, outside: true });
});
it('only accepts the exact requested start with enough capacity for the entire visit', () => {
	const free = day(['07:30', '08:00'], ['08:30', '09:00']);
	expect(findPlacement([morning], 480, 'u', free)).toBeNull();
	expect(findPlacement([morning], 495, 'u', free)).toBeNull();
	expect(findPlacement([morning], 510, 'u', free)?.minutes).toBe(510);
	expect(findPlacement([morning], 500, 'u', day(['08:15', '08:44']))).toBeNull();
	expect(findPlacement([{ ...morning, arrivalWindow: null }], 595, 'u', day(['09:00', '11:00']))?.minutes).toBe(595);
});
it('keeps the supplied order of duration-only needs and prefers the closest explicit wish', () => {
	const a = { ...evening, durationOnly: true, arrivalWindow: null },
		b = { ...morning, durationOnly: true, arrivalWindow: null };
	expect(nearestVisit([a, b], 480, timeZone).visit).toBe(a);
	expect(nearestVisit([b, evening], 480, timeZone).visit).toBe(evening);
	const late = { ...evening, start: at('22:00'), end: at('22:30'), arrivalWindow: null };
	expect(findPlacement([morning, late], 1260, 'u', day(['20:00', '23:00']))).toMatchObject({
		visitId: late.id,
		start: '2027-01-01T20:00:00.000Z',
		end: '2027-01-01T20:30:00.000Z',
	});
});

it('compares the whole preview, including its revision and selected team member', () => {
	const expected = findPlacement([morning], 480, 'u', day(['07:00', '10:00']))!;
	expect(matchesPlacement({ ...expected }, expected)).toBe(true);
	expect(matchesPlacement(null, expected)).toBe(false);
	for (const value of [
		{ revision: 2 },
		{ userId: 'other' },
		{ visitId: 'other' },
		{ minutes: 500 },
		{ outside: true },
		{ start: at('08:00') },
		{ end: at('09:00') },
	])
		expect(matchesPlacement({ ...expected, ...value }, expected)).toBe(false);
});

const user = newId<UserId>();
const open = { ...morning, assigneeId: null, status: 'planned' as const, billedInvoiceId: null };
function roster(date: string, from: string, to: string, zone = timeZone): TourDay {
	return {
		date,
		timeZone: zone,
		people: [{ userId: user, confirmed: true, free: [{ start: Date.parse(from), end: Date.parse(to) }] }],
	};
}

it('uses the same office time for an automatic proposal, a manual check and the arrival warning', () => {
	const visit = {
		...open,
		start: '2027-01-05T13:00:00.000Z',
		end: '2027-01-05T13:30:00.000Z',
		arrivalWindow: { from: '08:00', to: '08:30' },
	};
	const slots = roster('2027-01-05', visit.start, visit.end, 'America/New_York');
	const [proposal] = plannedPlacements([visit], [], [user], slots);
	expect(proposal).toMatchObject({ start: visit.start, end: visit.end, minutes: 480, outside: false });
	expect(matchesPlacement(findPlacement([visit], 480, user, slots), proposal)).toBe(true);
	expect(withinArrivalWindow(visit.start, visit.arrivalWindow, slots.timeZone)).toBe(true);
	expect(withinArrivalWindow(visit.start, visit.arrivalWindow, 'Asia/Tokyo')).toBe(false);
});

it('skips nonexistent office minutes and can use the later occurrence of a repeated minute', () => {
	const visit = {
		...open,
		start: '2026-03-29T00:00:00Z',
		end: '2026-03-29T00:30:00Z',
		arrivalWindow: { from: '02:15', to: '02:45' },
	};
	const spring = roster('2026-03-29', '2026-03-28T23:00Z', '2026-03-29T07:00Z');
	expect(plannedPlacements([visit], [], [user], spring)).toEqual([]);
	const autumn = roster('2026-10-25', '2026-10-25T01:00Z', '2026-10-25T02:00Z');
	const repeated = { ...visit, start: '2026-10-25T00:15Z', end: '2026-10-25T00:45Z' };
	const [proposal] = plannedPlacements([repeated], [], [user], autumn);
	expect(proposal).toMatchObject({ start: '2026-10-25T01:15:00.000Z', minutes: 135 });
	expect(findPlacement([repeated], 135, user, autumn)).toEqual(proposal);
});

it('skips visits outside the office date, reserved or billed visits, and simultaneous proposals', () => {
	const slots = roster(date, at('08:00'), at('08:30'));
	const otherDay = { ...open, start: '2026-12-31T22:30:00Z', end: '2026-12-31T23:00:00Z', durationOnly: true };
	const other = { ...open, id: newId<typeof open.id>() };
	expect(
		plannedPlacements(
			[otherDay, { ...open, billedInvoiceId: newId() }, { ...open, status: 'done' }],
			[],
			[user],
			slots,
		),
	).toEqual([]);
	const result = plannedPlacements([open, other], [], [user], slots);
	expect(result).toHaveLength(1);
	expect(result[0].visitId).toBe(open.id);
});

it('tells confirmed hours of the day apart from a whole day that only counts as free', () => {
	const week = (weekStart: string, revision: number) => ({
		weekStart,
		timeZone,
		people: [
			{
				userId: 'a',
				revision,
				windows: revision ? [{ weekday: 7, startMinute: 480, endMinute: 720 }] : [],
				days: dutyDays(weekStart, { targets: [], fallback: 1800, days: [], accounts: [] }),
			},
		],
	});
	// The following week is needed for visits past midnight. Its hours say nothing about Sunday.
	const sunday = '2026-11-29';
	expect(tourDay(sunday, [week('2026-11-23', 0), week('2026-11-30', 1)], []).people[0]).toMatchObject({
		confirmed: false,
	});
	const [person] = tourDay(sunday, [week('2026-11-23', 1), week('2026-11-30', 0)], []).people;
	expect(person.confirmed).toBe(true);
	expect(person.free[0]).toEqual({
		start: Date.parse('2026-11-29T08:00:00+01:00'),
		end: Date.parse('2026-11-29T12:00:00+01:00'),
	});
});
