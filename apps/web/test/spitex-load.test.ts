import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { atTime } from '@clinks/domain/dates';
import type { AppointmentId, UserId } from '@clinks/domain/ids';
import {
	dayLoad,
	dayTargetMinutes,
	overloadMinutes,
	tourTotal,
	visitsOn,
	workHours,
} from '../src/lib/features/spitex/load.ts';

describe('Spitex load', () => {
	it('writes hours of work without a leading zero, also beyond a day', () => {
		assert.equal(workHours(0), '0:00');
		assert.equal(workHours(75), '1:15');
		assert.equal(workHours(1230), '20:30');
	});

	it('fills the bar up to a full day and marks an overbooked one', () => {
		assert.deepEqual(dayLoad(0), { share: 0, over: false });
		assert.deepEqual(dayLoad(dayTargetMinutes / 2), { share: 0.5, over: false });
		assert.deepEqual(dayLoad(overloadMinutes), { share: 1, over: false });
		assert.deepEqual(dayLoad(overloadMinutes + 15), { share: 1, over: true });
	});
});

describe('visible tour totals', () => {
	const date = '2026-11-23';
	const next = '2026-11-24';
	const worker = 'worker' as UserId;
	const first = {
		id: 'first' as AppointmentId,
		assigneeId: worker,
		status: 'confirmed' as const,
		start: atTime(date, '07:30'),
		end: atTime(date, '08:00'),
	};
	const open = {
		id: 'second' as AppointmentId,
		assigneeId: null,
		status: 'planned' as const,
		start: atTime(date, '23:45'),
		end: atTime(next, '00:30'),
	};

	it('includes open work once while assigning or filtering a visit', () => {
		const visits = [first, open];
		const assigned = { ...open, assigneeId: worker };
		const initial = { count: 2, minutes: 75, open: 1 };
		assert.deepEqual(tourTotal(visits), initial);
		assert.deepEqual(tourTotal([...visits, assigned]), { ...initial, open: 0 });
		assert.deepEqual(tourTotal([first, assigned]), { ...initial, open: 0 });
		assert.deepEqual(tourTotal(visits.filter((visit) => visit.assigneeId !== worker)), {
			count: 1,
			minutes: 45,
			open: 1,
		});
	});

	it('uses the local start day, ignores cancelled visits and moves the whole duration to the new day', () => {
		const before = [first, open, { ...first, id: 'third' as AppointmentId, status: 'cancelled' as const }];
		assert.deepEqual(tourTotal(visitsOn(before, date)), { count: 2, minutes: 75, open: 1 });
		assert.deepEqual(tourTotal(visitsOn(before, next)), { count: 0, minutes: 0, open: 0 });
		const moved = [first, { ...open, start: atTime(next, '00:05'), end: atTime(next, '00:50') }];
		assert.deepEqual(tourTotal(visitsOn(moved, date)), { count: 1, minutes: 30, open: 0 });
		assert.deepEqual(tourTotal(visitsOn(moved, next)), { count: 1, minutes: 45, open: 1 });
	});
});
