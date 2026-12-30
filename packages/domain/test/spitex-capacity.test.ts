import { expect, it } from 'vitest';
import {
	capacityTotals,
	dutyDays,
	teamCapacity,
	validWindows,
	capacityAccess,
	type ShiftWindow,
} from '../src/spitex/spitex-capacity.ts';

const monday = '2026-11-23';
const early = { weekday: 1, startMinute: 480, endMinute: 840 };
const full = () => dutyDays(monday, { targets: [], fallback: 1800, days: [], accounts: [] });
function booking(start: string, end: string, status = 'planned', assigneeId = 'a') {
	return { assigneeId, start: monday + 'T' + start + ':00+01:00', end: monday + 'T' + end + ':00+01:00', status };
}
function week(windows: ShiftWindow[] = [early], appointments: ReturnType<typeof booking>[] = [], days = full()) {
	return teamCapacity(
		{ weekStart: days[0].date, timeZone: 'Europe/Zurich', people: [{ userId: 'a', revision: 1, windows, days }] },
		appointments,
	)[0].days;
}
it('sums all assignments, but keeps two separate gaps and ignores cancelled and foreign bookings', () => {
	const [day] = week(
		[early],
		[booking('09:00', '13:00'), booking('08:00', '09:00', 'cancelled'), booking('13:00', '14:00', 'planned', 'b')],
	);
	expect(capacityTotals([day])).toEqual({ target: 360, planned: 240, remaining: 120, overlap: false });
	expect(day.free.map((w) => (w.end - w.start) / 60000)).toEqual([60, 60]);
	expect(day.busy).toHaveLength(1);
});
it('shows overbooking and overlapping obligations but removes busy time only once', () => {
	const days = week([early], [booking('08:00', '12:00'), booking('10:00', '13:00')]);
	expect(capacityTotals([days[0]])).toEqual({ target: 360, planned: 420, remaining: -60, overlap: true });
	expect(days[0].free.map((w) => (w.end - w.start) / 60000)).toEqual([60]);
	expect(capacityTotals(days)).toEqual({ target: 1800, planned: 420, remaining: 1380, overlap: true });
	expect(week([early], [booking('08:00', '10:00'), booking('10:00', '13:00')])[0].overlap).toBe(false);
});
it('changes targets on the effective date and treats half days as unspecified hours', () => {
	const days = dutyDays(monday, {
		targets: [
			{ validFrom: monday, weeklyTargetMinutes: 1800 },
			{ validFrom: '2026-11-25', weeklyTargetMinutes: 1200 },
		],
		fallback: 2100,
		days: [
			{ date: monday, kind: 'vacation', half: true },
			{ date: '2026-11-24', kind: 'sick', half: false },
		],
		accounts: [],
	});
	const loaded = week([early, { ...early, weekday: 2 }], [], days);
	expect(days.map((x) => x.target)).toEqual([180, 0, 240, 240, 240, 0, 0]);
	expect(days[0]).toEqual({ date: monday, target: 180, absence: 'half' });
	expect(capacityTotals(loaded).target).toBe(900);
	expect(loaded.every((d) => d.free.length === 0)).toBe(true);
	expect(loaded[2].confirmed).toBe(false);
});
it('does not infer availability from a workload or assume full time when the target is unknown', () => {
	const days = dutyDays(monday, { targets: [], fallback: null, days: [], accounts: [] });
	const result = week([], [booking('08:00', '09:00')], days);
	expect(capacityTotals(result)).toEqual({ target: null, planned: 60, remaining: null, overlap: false });
	expect(result[0].confirmed).toBe(false);
	expect(week([])[0].free).toEqual([]);
});
it('uses the account canton but honours an explicit working day', () => {
	const data = { targets: [], fallback: 1800, accounts: [{ year: 2026, canton: 'BE' }], days: [] };
	expect(dutyDays('2026-12-21', data)[4].absence).toBe('full');
	expect(
		dutyDays('2026-12-21', { ...data, days: [{ date: '2026-12-25', kind: 'work', half: false }] })[4].absence,
	).toBe('none');
});
it('splits at workspace midnight, including the clock change, and respects the duration of actual hours', () => {
	const days = dutyDays('2026-03-23', { targets: [], fallback: 1800, days: [], accounts: [] });
	const result = week(
		[{ weekday: 7, startMinute: 60, endMinute: 300 }],
		[{ assigneeId: 'a', start: '2026-03-28T22:15:00Z', end: '2026-03-29T01:15:00Z', status: 'done' }],
		days,
	);
	expect(result[5].planned).toBe(45);
	expect(result[6].planned).toBe(135);
	expect(result[6].free.map((w) => (w.end - w.start) / 60000)).toEqual([105]);
	const autumn = dutyDays('2026-10-19', { targets: [], fallback: 1800, days: [], accounts: [] });
	expect(
		week([{ weekday: 7, startMinute: 60, endMinute: 240 }], [], autumn)[6].free.map((w) => (w.end - w.start) / 60000),
	).toEqual([240]);
});
it('validates shift boundaries, distinguishes breaks and merges adjacent confirmations', () => {
	const more = { ...early, startMinute: 840, endMinute: 1020 };
	expect(validWindows([more, early])).toBe(true);
	expect(week([more, early])[0].free).toHaveLength(1);
	expect(week([{ ...more, startMinute: 880 }, early])[0].free).toHaveLength(2);
	for (const bad of [
		{ weekday: 0 },
		{ weekday: 8 },
		{ startMinute: -10 },
		{ endMinute: 1441 },
		{ endMinute: 480 },
		{ endMinute: 70.25 },
	])
		expect(validWindows([{ ...early, ...bad }])).toBe(false);
	expect(validWindows([early, { ...more, startMinute: 839 }])).toBe(false);
});
it('requires explicit team rights even for people with a writable calendar', () => {
	const base = ['spitex.read', 'spitex.write', 'calendar.read', 'calendar.write'];
	const access = (...rights: string[]) => capacityAccess((p) => rights.includes(p));
	expect(access(...base)).toEqual({ read: false, write: false });
	expect(access(...base, 'time.approve')).toEqual({ read: true, write: false });
	expect(access(...base, 'spitex.release')).toEqual({ read: true, write: true });
	expect(access('team.manage', 'calendar.read')).toEqual({ read: false, write: false });
});

it('keeps the known free half and closes intervening weekend shifts', () => {
	const days = dutyDays(monday, {
		targets: [],
		fallback: 1800,
		days: [],
		accounts: [],
		vacations: [
			{ startsOn: monday, endsOn: monday, startsPm: false, endsAm: true },
			{ startsOn: '2026-11-27', endsOn: '2026-11-30', startsPm: true, endsAm: false },
		],
	});
	const result = week([early, { ...early, weekday: 5 }, { ...early, weekday: 6 }], [], days);
	expect(result[0].free.map((s) => (s.end - s.start) / 60000)).toEqual([120]);
	expect(result[4].free.map((s) => (s.end - s.start) / 60000)).toEqual([240]);
	expect(result[5].absence).toBe('full');
	expect(result[5].free).toEqual([]);
});
