import { describe, expect, it } from 'vitest';
import type { Appointment } from '@clinks/domain/appointments';
import type { VisitNeed } from '@clinks/domain/care';
import { newId, type TenantId } from '@clinks/domain/ids';
import { draftWeek, totalsByDay } from '../src/lib/features/spitex/treatment-week.ts';
import { draftChanges } from '../src/lib/features/spitex/treatment-changes.ts';

const zone = 'Europe/Zurich';
const monday = '2027-03-22';
const meta = {
	tenantId: newId<TenantId>(),
	createdAt: '2027-03-01T11:00:00Z',
	updatedAt: '2027-03-01T11:00:00Z',
	revision: 4,
};
function pattern(): VisitNeed {
	return {
		...meta,
		id: newId(),
		partyId: newId(),
		title: 'Pflege',
		notes: '',
		startsOn: monday,
		endsOn: '2027-06-30',
		weekdays: [1, 7],
		weeklyPlan: { until: null },
		startTime: '12:00',
		durationMinutes: 30,
		arrivalWindow: null,
	};
}
function sunday(need: VisitNeed): Appointment {
	return {
		...meta,
		id: newId(),
		partyId: need.partyId,
		seriesId: need.id,
		title: 'Abend',
		kind: 'spitex',
		status: 'planned',
		assigneeId: null,
		start: '2027-03-28T17:00:00Z',
		end: '2027-03-28T17:45:00Z',
		location: '',
		notes: '',
		revision: 7,
		arrivalWindow: null,
		service: 'support',
		billedInvoiceId: null,
	};
}

describe('weekly treatment editor', () => {
	it('edits a single local occurrence by its own revision and keeps assigned time in the daily total', () => {
		const need = pattern();
		const visit = sunday(need);
		const booked = {
			...visit,
			id: newId<Appointment['id']>(),
			seriesId: null,
			assigneeId: newId<NonNullable<Appointment['assigneeId']>>(),
		};
		const visits = [visit, booked];
		const days = draftWeek(monday, monday, [need], visits, zone);
		const row = days[6].rows[0];
		expect(days[6].rows).toHaveLength(1);
		expect(row).toMatchObject({ scope: 'one', values: { startTime: '19:00', title: 'Abend', durationMinutes: 45 } });
		expect(draftChanges(days, [need])).toEqual([]);
		row.values.durationMinutes = 20;
		expect(totalsByDay(days, visits, zone)[6]).toEqual({ count: 2, minutes: 65 });
		expect(draftChanges(days, [need])).toMatchObject([
			{
				id: visit.id,
				revision: 7,
				single: true,
				values: { startsOn: '2027-03-28', durationMinutes: 20, weeklyPlan: null },
			},
		]);
	});
	it('coalesces weekday edits without changing the loaded schedule or the day order', () => {
		const need = pattern();
		const days = draftWeek(monday, monday, [need], [], zone);
		days[0].rows[0].removed = true;
		days[6].rows[0].values.title = 'Rollstuhl';
		const reversed = days.toReversed();
		expect(draftChanges(reversed, [need])).toMatchObject([
			{
				id: need.id,
				revision: 4,
				effectiveFrom: monday,
				values: {
					weeklyPlan: {
						overrides: [
							{ weekday: 1, values: null },
							{ weekday: 7, values: { title: 'Rollstuhl' } },
						],
					},
				},
			},
		]);
		expect(reversed[0].date).toBe('2027-03-28');
		expect(need.weeklyPlan).toEqual({ until: null });
		days[6].rows[0].removed = true;
		expect(draftChanges(days, [need])).toMatchObject([{ id: need.id, values: null }]);
	});
	it('keeps a series draft independent of nested arrival windows and distinguishes the future view', () => {
		const need = pattern();
		const window = { from: '07:00', to: '10:00' };
		need.weeklyPlan = {
			until: null,
			overrides: [
				{
					weekday: 1,
					from: monday,
					values: {
						title: 'Montag',
						notes: '',
						startTime: '08:00',
						durationMinutes: 25,
						arrivalWindow: window,
						service: null,
					},
				},
			],
		};
		const days = draftWeek(monday, monday, [need], undefined, zone);
		expect(days).toHaveLength(1);
		const row = days[0].rows[0];
		expect(row.scope).toBe('future');
		row.values.arrivalWindow!.from = '07:30';
		expect(window.from).toBe('07:00');
	});
});
