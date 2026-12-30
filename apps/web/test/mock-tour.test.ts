import { afterEach, expect, it, vi } from 'vitest';
import type { PlanChange } from '@clinks/contracts/tour';
import { newId, type SeriesId } from '@clinks/domain/ids';
import { DemoBookingStore } from '../src/lib/demo/booking/state.ts';
import { demoCapacity } from '../src/lib/demo/spitex/capacity.ts';
import { setup } from './support/demo.ts';

afterEach(() => {
	vi.useRealTimers();
});

it('extends an open series once and requires a new preview after assignment, as in the API', async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2030-01-02T10:00:00Z'));
	const { as, db, context, storage } = setup();
	const user = as('besi@stille.ch', 'Stille Spitex Seeland');
	const capacity = demoCapacity(db, context, new DemoBookingStore(storage));
	const partyId = db
		.table('clientFacets')
		.find((f) => f.tenantId === context.tenantId() && f.status === 'active')!.partyId;
	const id = newId<SeriesId>();
	const from = '2030-01-07';
	const plan = (change: PlanChange, token: string | null = null) =>
		capacity.revise({ partyId, from, changes: [change], token });
	const visits = () => db.table('appointments').filter((v) => v.seriesId === id);
	const rule: PlanChange = {
		id,
		revision: 0,
		single: false,
		values: {
			title: 'Morgen',
			notes: '',
			service: 'basic_care',
			durationMinutes: 30,
			startsOn: from,
			endsOn: '2030-04-09',
			weekdays: [1],
			intervalDays: null,
			intervalWeeks: 1,
			startTime: '08:00',
			arrivalWindow: { from: '07:30', to: '08:30' },
			weeklyPlan: { until: null },
		},
	};
	const preview = await plan(rule);
	expect(preview.created).toBe(14);
	expect(visits()).toHaveLength(0);
	await plan(rule, preview.token);
	await expect(
		capacity.saveRule(id, {
			revision: 1,
			action: { kind: 'revoke', ruleId: newId() },
			visits: [],
		}),
	).rejects.toMatchObject({ code: 'conflict' });
	expect(db.table('visitNeeds').find((row) => row.id === id)?.revision).toBe(1);
	expect(visits()).toHaveLength(14);
	await capacity.ensureWeek('2030-06-03');
	await capacity.ensureWeek('2030-06-03');
	expect(visits()).toHaveLength(15);
	expect(visits()[0].start).toContain('T07:00');
	expect(visits().at(-1)).toMatchObject({
		visitOrigin: { date: '2030-06-03', revision: 1 },
		service: 'basic_care',
		start: '2030-06-03T06:00:00.000Z',
	});
	const stop = { id, revision: 1, single: false, values: null };
	const old = await plan(stop);
	const assigned = visits()[0];
	assigned.assigneeId = user.id;
	assigned.revision++;
	await expect(plan(stop, old.token)).rejects.toMatchObject({ code: 'conflict' });
	expect(visits().filter((v) => v.status !== 'cancelled')).toHaveLength(15);
	const checked = await plan(stop);
	expect(checked.protectedVisits).toMatchObject([{ id: assigned.id, assigneeId: user.id }]);
	await plan(stop, checked.token);
	await capacity.ensureWeek('2030-07-01');
	expect(
		visits()
			.filter((v) => v.status !== 'cancelled')
			.map((v) => v.id),
	).toEqual([assigned.id]);
});
