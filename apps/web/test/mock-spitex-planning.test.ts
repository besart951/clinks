import { expect, it } from 'vitest';
import { capacityPlan } from '@clinks/contracts/spitex-capacity';
import { reserveView } from '@clinks/contracts/spitex-reserve';
import { demoVisitReserve } from '../src/lib/demo/spitex/reserve.ts';
import { demoCapacity } from '../src/lib/demo/spitex/capacity.ts';
import { DemoBookingStore } from '../src/lib/demo/booking/state.ts';
import { setup } from './support/demo.ts';

const weekStart = '2030-01-07';
const windows = [{ weekday: 1, startMinute: 480, endMinute: 660 }];

function office() {
	const { db, context, storage, as } = setup();
	const owner = as('besi@stille.ch', 'Stille Spitex Seeland');
	const bookings = new DemoBookingStore(storage);
	const capacity = demoCapacity(db, context, bookings);
	const reserve = demoVisitReserve(db, context);
	const visit = db
		.table('appointments')
		.find(
			(row) =>
				row.tenantId === context.tenantId() &&
				row.kind === 'spitex' &&
				row.status === 'planned' &&
				!row.assigneeId &&
				!row.reserveState,
		)!;
	return { db, context, bookings, owner, capacity, reserve, visit };
}

it('requires a valid Monday and keeps the same permission boundary between tours and personnel files', async () => {
	const { db, context, bookings, capacity, owner } = office();
	const planner = demoCapacity(
		db,
		{
			...context,
			can: (permission) =>
				['spitex.read', 'spitex.write', 'calendar.read', 'calendar.write'].includes(String(permission)),
		},
		bookings,
	);
	await expect(planner.slots(weekStart)).resolves.toBeDefined();
	await expect(planner.get(weekStart)).rejects.toMatchObject({ code: 'forbidden' });
	await expect(planner.save({ weekStart, userId: owner.id, revision: 0, windows })).rejects.toMatchObject({
		code: 'forbidden',
	});
	await expect(capacity.get('2030-01-08')).rejects.toMatchObject({ code: 'validation' });
});

it('rechecks the revision, protects active hours and retains the revision when the last window is removed', async () => {
	const { capacity, owner } = office();
	const change = { weekStart, userId: owner.id, revision: 0, windows };
	const first = await capacity.save(change);
	expect(capacityPlan.parse(first)).toEqual(first);
	expect(first.people.find((p) => p.userId === owner.id)).toMatchObject({ revision: 1, windows });
	await expect(capacity.save(change)).rejects.toMatchObject({ code: 'conflict' });
	const empty = await capacity.save({ ...change, revision: 1, windows: [] });
	expect(empty.people.find((p) => p.userId === owner.id)).toMatchObject({ revision: 2, windows: [] });
	await expect(capacity.get(weekStart)).resolves.toEqual(empty);
});

it('rejects invalid revisions before treating an empty substitute list as unchanged', async () => {
	const { visit, reserve } = office();
	const before = await reserve.get(visit.id);
	expect(before.candidates).toEqual([]);
	await expect(reserve.save(visit.id, 0, [])).rejects.toMatchObject({ code: 'validation' });
	await expect(reserve.get(visit.id)).resolves.toEqual(before);
});

it('removes a confirmed substitute from eligible staff and returns the same state when a decision is retried', async () => {
	const { visit, reserve } = office();
	const before = await reserve.get(visit.id);
	const [first, second] = before.eligibleUserIds;
	const saved = await reserve.save(visit.id, before.revision, [first, second]);
	await expect(reserve.decide(visit.id, saved.revision, second, 'confirm')).rejects.toMatchObject({ code: 'conflict' });
	const declined = await reserve.decide(visit.id, saved.revision, first, 'decline');
	const confirmed = await reserve.decide(visit.id, declined.revision, second, 'confirm');
	expect(reserveView.parse(confirmed)).toEqual(confirmed);
	expect(confirmed.confirmedUserId).toBe(second);
	expect(confirmed.eligibleUserIds).not.toContain(second);
	await expect(reserve.decide(visit.id, declined.revision, second, 'confirm')).resolves.toEqual(confirmed);
	await expect(reserve.get(visit.id)).resolves.toEqual(confirmed);
});
