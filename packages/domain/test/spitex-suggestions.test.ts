import { expect, it } from 'vitest';
import { dutyDays, type DutyWeek, type ShiftWindow } from '../src/spitex/spitex-capacity.ts';
import type { ReserveSnapshot } from '../src/spitex/spitex-reserve.ts';
import { suggestStaff, matchesSuggestion, visitPeriod, visitWeeks } from '../src/spitex/spitex-suggestions.ts';

const weekStart = '2026-11-23',
	timeZone = 'Europe/Zurich';
const current: ReserveSnapshot = {
	revision: 1,
	status: 'planned',
	reserveState: null,
	sourceLabel: null,
	assigneeId: null,
	candidates: [],
	eligibleUserIds: ['a', 'b', 'c', 'd', 'e', 'f'],
};
const at = (time: string, day = weekStart) => day + 'T' + time + ':00+01:00';
const period = visitPeriod(at('10:00'), at('11:00'), timeZone);
function person(
	userId: string,
	start = weekStart,
	windows: ShiftWindow[] = [{ weekday: 1, startMinute: 480, endMinute: 780 }],
): DutyWeek {
	return {
		userId,
		revision: 2,
		windows,
		days: dutyDays(start, { targets: [], fallback: null, days: [], accounts: [] }),
	};
}
function booking(assigneeId: string, start: string, end: string, status = 'planned') {
	return { assigneeId, start: at(start), end: at(end), status };
}
it('honours both exact boundaries, busy minutes, unspecified absences and unconfirmed windows', () => {
	const people = current.eligibleUserIds.map((id) => person(id));
	people[2].days[0].absence = 'full';
	people[3].days[0].absence = 'half';
	people[4].windows = [];
	people[5].windows[0].endMinute = 659;
	const result = suggestStaff(
		current,
		period,
		[{ weekStart, timeZone, people }],
		[
			booking('a', '09:00', '10:00'),
			booking('a', '11:00', '11:45'),
			booking('a', '10:15', '11:00', 'cancelled'),
			booking('b', '10:59', '11:00'),
		],
	);
	expect(result).toEqual([{ userId: 'a', planned: 105, windowRevisions: [2] }]);
	expect(matchesSuggestion(result, { userId: 'a', windowRevisions: [1] })).toBe(false);
	expect(matchesSuggestion(result, { userId: 'b', windowRevisions: [2] })).toBe(false);
});
it('orders by local daily load with stable ties and never combines gaps around a break', () => {
	const people = ['d', 'c', 'b', 'a', 'other'].map((id) => person(id));
	people[0].windows = [
		{ weekday: 1, startMinute: 480, endMinute: 630 },
		{ weekday: 1, startMinute: 631, endMinute: 750 },
	];
	const bookings = [
		booking('a', '07:00', '08:00'),
		{ ...booking('b', '07:00', '11:00'), start: at('07:00', '2026-11-24'), end: at('11:00', '2026-11-24') },
	];
	for (const order of [people, [...people].reverse()]) {
		const result = suggestStaff(current, period, [{ weekStart, timeZone, people: order }], bookings);
		expect(result.map((s) => [s.userId, s.planned])).toEqual([
			['b', 0],
			['c', 0],
			['a', 60],
		]);
	}
});
it('keeps the next reserve person in front even when another has more time', () => {
	const queued: ReserveSnapshot = {
		...current,
		reserveState: 'open',
		candidates: [
			{ userId: 'a', status: 'pending' },
			{ userId: 'b', status: 'pending' },
		],
	};
	const weeks = [{ weekStart, timeZone, people: [person('b'), person('a')] }];
	expect(suggestStaff(queued, period, weeks, [booking('a', '10:20', '10:25')])).toEqual([]);
	expect(suggestStaff(queued, period, weeks, [booking('a', '09:00', '09:55')]).map((x) => x.userId)).toEqual(['a']);
	expect(suggestStaff({ ...queued, eligibleUserIds: ['b'] }, period, weeks, [])).toEqual([]);
	expect(suggestStaff({ ...current, assigneeId: 'c' }, period, weeks, [])).toEqual([]);
	for (const status of ['done', 'cancelled'])
		expect(suggestStaff({ ...current, status }, period, weeks, [])).toEqual([]);
});
it('requires both weekly confirmations when crossing a local Monday, and only one when ending at midnight', () => {
	const next = '2026-11-30';
	const sunday = at('23:30', '2026-11-29');
	const night = visitPeriod(sunday, at('00:15', next), timeZone);
	expect([...visitWeeks(night)]).toEqual([weekStart, next]);
	const first = {
		weekStart,
		timeZone,
		people: [person('a', weekStart, [{ weekday: 7, startMinute: 1380, endMinute: 1440 }])],
	};
	const second = {
		weekStart: next,
		timeZone,
		people: [{ ...person('a', next, [{ weekday: 1, startMinute: 0, endMinute: 30 }]), revision: 7 }],
	};
	expect(suggestStaff(current, night, [first], [])).toEqual([]);
	const result = suggestStaff(current, night, [first, second], []);
	expect(matchesSuggestion(result, { userId: 'a', windowRevisions: [2, 7] })).toBe(true);
	expect(matchesSuggestion(result, { userId: 'a', windowRevisions: [2] })).toBe(false);
	expect(matchesSuggestion(result, { userId: 'a', windowRevisions: [2, 6] })).toBe(false);
	second.people[0].windows[0].startMinute = 1;
	expect(suggestStaff(current, night, [first, second], [])).toEqual([]);
	const midnight = visitPeriod(sunday, at('00:00', next), timeZone);
	expect([...visitWeeks(midnight)]).toEqual([weekStart]);
	expect(suggestStaff(current, midnight, [first], [])).toHaveLength(1);
});
it('checks the whole elapsed visit when the local clock repeats', () => {
	const weekStart = '2026-10-19';
	const autumn = visitPeriod('2026-10-25T02:30:00+02:00', '2026-10-25T02:45:00+01:00', timeZone);
	const weeks = [
		{ weekStart, timeZone, people: [person('a', weekStart, [{ weekday: 7, startMinute: 60, endMinute: 180 }])] },
	];
	expect(suggestStaff(current, autumn, weeks, [])).toHaveLength(1);
	expect(
		suggestStaff(current, autumn, weeks, [
			{ assigneeId: 'a', start: '2026-10-25T02:10:00+01:00', end: '2026-10-25T02:11:00+01:00', status: 'confirmed' },
		]),
	).toEqual([]);
});
