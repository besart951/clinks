import { addDays, atTime, isoWeekday, minutesToTime, startOfWeek } from '@clinks/domain/dates';
import { type TenantId } from '@clinks/domain/ids';
import type { User } from '@clinks/domain/tenancy';
import { type SeedContext, add, between } from './context.ts';

export function seedWorkTime(context: SeedContext, tenantId: TenantId, staff: User[]) {
	const monday = startOfWeek(context.today);
	const lastMonday = addDays(monday, -7);
	const block = (
		userId: User['id'],
		date: string,
		from: string,
		to: string | null,
		kind: 'work' | 'break',
		note = '',
		coords?: {
			startLat: number;
			startLng: number;
			startAccuracyM: number;
			endLat?: number;
			endLng?: number;
			endAccuracyM?: number;
		},
	) =>
		add(context, 'workBlocks', {
			tenantId,
			userId,
			date,
			startsAt: atTime(date, from),
			endsAt: to === null ? null : atTime(date, to),
			kind,
			note,
			...coords,
		});
	const tours = ['Tour Nord', 'Tour Süd', 'Tour Zentrum', 'Pflegedokumentation'];
	staff.forEach((person, index) => {
		for (let offset = 0; offset < 12; offset++) {
			const date = addDays(lastMonday, offset);
			const weekday = offset % 7;
			if (weekday > 4 || date >= context.today) continue;
			if (index === 3 && date >= monday) {
				add(context, 'workDays', {
					tenantId,
					userId: person.id,
					date,
					kind: 'sick',
					half: false,
					note: '',
					extras: [],
				});
				continue;
			}
			const start = 7 * 60 + 15 + between(context, 0, 45);
			const lunch = 12 * 60 + between(context, 0, 15);
			const pause = index === 0 && date === addDays(monday, 3) ? 20 : 30 + between(context, 0, 15);
			const end = lunch + pause + 3 * 60 + 50 + between(context, 0, 25);
			const tour = tours[(index + offset) % tours.length];
			const latOffset = (index * 3 + offset) * 0.0012;
			const lngOffset = (index * 2 + (offset % 3)) * 0.0015;
			const morningCoords = {
				startLat: Number((47.1368 + latOffset).toFixed(6)),
				startLng: Number((7.2467 + lngOffset).toFixed(6)),
				startAccuracyM: 12 + ((index + offset) % 8),
				endLat: Number((47.1404 + latOffset).toFixed(6)),
				endLng: Number((7.2518 + lngOffset).toFixed(6)),
				endAccuracyM: 16 + ((index + offset) % 10),
			};
			const afternoonCoords = {
				startLat: morningCoords.endLat,
				startLng: morningCoords.endLng,
				startAccuracyM: 14,
				endLat: Number((47.1352 + latOffset).toFixed(6)),
				endLng: Number((7.2449 + lngOffset).toFixed(6)),
				endAccuracyM: 19,
			};
			block(person.id, date, minutesToTime(start), minutesToTime(lunch), 'work', tour, morningCoords);
			block(person.id, date, minutesToTime(lunch), minutesToTime(lunch + pause), 'break');
			block(person.id, date, minutesToTime(lunch + pause), minutesToTime(end), 'work', tour, afternoonCoords);
		}
		if (index > 0)
			add(context, 'workWeeks', {
				tenantId,
				userId: person.id,
				weekStart: lastMonday,
				status: index % 3 === 0 ? 'approved' : 'submitted',
				decidedBy: index % 3 === 0 ? staff[0].id : null,
				decidedAt: index % 3 === 0 ? atTime(monday, '08:00') : null,
			});
	});
	// Accounts of the year: counting from last week, with what last year left over, holidays of Zurich.
	const year = Number(context.today.slice(0, 4));
	staff.forEach((person, index) =>
		add(context, 'workAccounts', {
			tenantId,
			userId: person.id,
			year,
			vacationTenths: index === 2 ? 200 : 250,
			employedFrom: index === 1 ? year + '-05-18' : year + '-01-01',
			carryoverVacationTenths: [20, 0, 35, 10, 0][index % 5],
			carryoverMinutes: [750, -90, 320, 1210, 45][index % 5],
			startsOn: lastMonday,
			canton: 'ZH',
		}),
	);
	// Vacation already taken in summer and three days planned between the holidays.
	for (const date of [`${year}-07-13`, `${year}-07-14`, `${year}-07-15`, `${year}-07-16`, `${year}-07-17`])
		add(context, 'workDays', {
			tenantId,
			userId: staff[0].id,
			date,
			kind: 'vacation',
			half: false,
			note: '',
			extras: [],
		});
	for (const date of [`${year}-12-28`, `${year}-12-29`, `${year}-12-30`].filter((date) => date > context.today))
		add(context, 'workDays', {
			tenantId,
			userId: staff[0].id,
			date,
			kind: 'vacation',
			half: false,
			note: '',
			extras: [],
		});
	// Today: a morning and a break; still running during the working day, clocked out in the evening.
	if (isoWeekday(context.today) <= 5 && context.now.getHours() >= 13) {
		const me = staff[0].id;
		block(me, context.today, '07:42', '12:05', 'work', 'Tour Süd', {
			startLat: 47.136812,
			startLng: 7.246734,
			startAccuracyM: 12,
			endLat: 47.141234,
			endLng: 7.250987,
			endAccuracyM: 18,
		});
		block(me, context.today, '12:05', '12:50', 'break');
		block(me, context.today, '12:50', context.now.getHours() < 18 ? null : '16:58', 'work', 'Tour Süd', {
			startLat: 47.141234,
			startLng: 7.250987,
			startAccuracyM: 15,
			...(context.now.getHours() < 18 ? {} : { endLat: 47.13702, endLng: 7.24711, endAccuracyM: 14 }),
		});
	}
	add(context, 'workDays', {
		tenantId,
		userId: staff[0].id,
		date: addDays(monday, 2) < context.today ? addDays(monday, 2) : lastMonday,
		kind: 'work',
		half: false,
		note: '',
		extras: [{ id: 'parking', kind: 'expense', label: 'Parkgebühren Zentrum', amount: 650 }],
	});
}

/**
 * Each employee's target since the start of the year; a change gets its own entry from its date. Seeded last, so
 * the rest of the demo stays the same.
 */
export function seedTargetTimes(context: SeedContext) {
	for (const facet of [...context.snapshot.employeeFacets])
		if (facet.userId && facet.weeklyTargetMinutes)
			add(context, 'targetTimes', {
				tenantId: facet.tenantId,
				userId: facet.userId,
				validFrom: `${context.today.slice(0, 4)}-01-01`,
				weeklyTargetMinutes: facet.weeklyTargetMinutes,
			});
}
