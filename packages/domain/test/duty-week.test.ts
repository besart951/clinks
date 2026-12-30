import { expect, it } from 'vitest';
import { dutyMembers, projectDutyWeek } from '../src/spitex/duty-week.ts';
import { canEditVisits, canPlanTours, capacityAccess } from '../src/spitex/spitex-capacity.ts';
import type { Permission } from '../src/access/modules.ts';

it('keeps visit rights, the tour calendar and personnel capacity distinct', () => {
	const rights = new Set<Permission>(['calendar.write', 'spitex.write', 'spitex.own.read']);
	const can = (p: Permission) => rights.has(p);
	expect(canEditVisits(can)).toBe(false);
	rights.add('spitex.read');
	expect(canEditVisits(can)).toBe(true);
	expect(canPlanTours(can)).toBe(false);
	rights.add('calendar.read');
	expect(canPlanTours(can)).toBe(true);
	expect(capacityAccess(can)).toEqual({ read: false, write: false });
	rights.add('time.approve');
	expect(capacityAccess(can)).toEqual({ read: true, write: false });
	rights.add('spitex.release');
	expect(capacityAccess(can)).toEqual({ read: true, write: true });
	rights.delete('spitex.write');
	expect(capacityAccess(can)).toEqual({ read: true, write: false });
	expect(canPlanTours(can)).toBe(false);
});

it('excludes inactive or unrelated people and keeps the eligible order without assuming a full workload', () => {
	const people = dutyMembers(
		['no-file', 'inactive', 'known'],
		[
			{ userId: 'known', active: true, weeklyTargetMinutes: 1800 },
			{ userId: 'inactive', active: false, weeklyTargetMinutes: 1200 },
			{ userId: 'unrelated', active: true, weeklyTargetMinutes: 1200 },
		],
	);
	expect(people).toEqual([
		{ userId: 'no-file', fallback: null },
		{ userId: 'known', fallback: 1800 },
	]);
});

it('projects only the effect of each person’s leave and time account without sharing editable windows', () => {
	const monday = '2026-11-23';
	const early = { weekday: 1, startMinute: 420, endMinute: 600, privateNote: 'private' };
	const time = { userId: 'a', date: monday, kind: 'sick', half: false, minutes: 380 };
	const plans = projectDutyWeek(
		monday,
		[
			{ userId: 'b', fallback: 900 },
			{ userId: 'a', fallback: 1500 },
		],
		{
			windows: [{ userId: 'a', windows: [early], revision: 3 }],
			days: [time],
			accounts: [],
			targets: [{ userId: 'a', validFrom: '2026-11-24', weeklyTargetMinutes: 1800 }],
			vacations: [{ userId: 'b', startsOn: monday, endsOn: monday, startsPm: true, endsAm: false }],
		},
	);
	const [b, a] = plans;
	expect(b).toMatchObject({ userId: 'b', windows: [], revision: 0 });
	expect(b.days[0]).toEqual({ date: monday, target: 90, absence: 'half', blockedHalf: 'pm' });
	expect(b.days[1].target).toBe(180);
	expect(a.days[0]).toEqual({ date: monday, target: 0, absence: 'full' });
	expect(a.days[1].target).toBe(360);
	expect(a.windows).toEqual([{ weekday: 1, startMinute: 420, endMinute: 600 }]);
	expect(a.revision).toBe(3);
	early.startMinute = 660;
	expect(a.windows[0].startMinute).toBe(420);
});
