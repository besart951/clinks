import { describe, expect, it, vi } from 'vitest';
import { atTime, toCalendarDate } from '@clinks/domain/dates';
import { newId, type WorkBlockId, type TenantId, type UserId } from '@clinks/domain/ids';
import type { WorkBlock } from '@clinks/domain/work-time';
import { stamp } from '../src/lib/data/database.ts';
import { ClockActions } from '../src/lib/features/time/clock-actions.ts';
import { WeekActions } from '../src/lib/features/time/week-actions.ts';
import { TimeTracking } from '../src/lib/features/time/time-tracking.svelte.ts';
import { setup } from './support/demo.ts';

function activeShift() {
	const me = newId<UserId>();
	const tenantId = newId<TenantId>();
	const today = '2026-11-17';
	const work = stamp<WorkBlock>({
		id: newId<WorkBlockId>(),
		tenantId,
		userId: me,
		kind: 'work',
		date: today,
		startsAt: atTime(today, '08:00'),
		endsAt: null,
		note: 'Morning',
	});
	return {
		me,
		tenantId,
		today,
		selected: today,
		nowIso: atTime(today, '10:00'),
		blocksOf: () => [work],
		running: work,
		team: [],
		weekOf: () => undefined,
	};
}

describe('switching the clock', () => {
	it('uses one instant for the end of a break and the next work block even if the clock ticks', async () => {
		const state = activeShift();
		state.running = { ...state.running, kind: 'break', note: '' };
		const { nowIso } = state;
		const update = vi.fn(async () => {
			state.nowIso = atTime(state.today, '10:01');
			return state.running;
		});
		const create = vi.fn();
		const timer = new ClockActions(state, { update, create });
		await timer.resume();
		expect(update).toHaveBeenCalledExactlyOnceWith(state.running.id, state.running.revision, { endsAt: nowIso });
		expect(create).toHaveBeenCalledExactlyOnceWith({
			userId: state.me,
			date: state.today,
			kind: 'work',
			startsAt: nowIso,
			endsAt: null,
			note: 'Morning',
		});
	});
	it.each(['user', 'tenant'])('does not start a break under a different %s', async (change) => {
		const state = activeShift();
		const create = vi.fn();
		const clock = new ClockActions(state, {
			create,
			async update() {
				if (change === 'user') state.me = newId();
				else state.tenantId = newId();
				return state.running;
			},
		});
		await clock.startBreak();
		expect(create).not.toHaveBeenCalled();
	});
	it('attaches one-shot coordinates on clock in and clock out and skips when unavailable', async () => {
		const state = activeShift();
		state.running = undefined as unknown as typeof state.running;
		const create = vi.fn(async (input) =>
			stamp<WorkBlock>({ id: newId<WorkBlockId>(), tenantId: state.tenantId, ...input }),
		);
		const update = vi.fn(async (_id, _rev, patch) => ({ ...state.running, ...patch }));
		const startSpot = { lat: 47.136812, lng: 7.246734, accuracyM: 14 };
		const endSpot = { lat: 47.139105, lng: 7.251208, accuracyM: 22 };
		let currentSpot: { lat: number; lng: number; accuracyM: number | null } | null = startSpot;
		const timer = new ClockActions(state, { create, update }, async () => currentSpot);

		await timer.clockIn();
		expect(create).toHaveBeenCalledWith(
			expect.objectContaining({
				startLat: startSpot.lat,
				startLng: startSpot.lng,
				startAccuracyM: startSpot.accuracyM,
			}),
		);

		state.running = { ...activeShift().running, kind: 'work' };
		currentSpot = endSpot;
		await timer.clockOut();
		expect(update).toHaveBeenCalledWith(
			state.running.id,
			state.running.revision,
			expect.objectContaining({
				endLat: endSpot.lat,
				endLng: endSpot.lng,
				endAccuracyM: endSpot.accuracyM,
			}),
		);

		currentSpot = null;
		update.mockClear();
		await timer.clockOut();
		expect(update).toHaveBeenCalledExactlyOnceWith(state.running.id, state.running.revision, { endsAt: state.nowIso });
	});
	it('aborts clock write if tenant or user changes while waiting for location', async () => {
		const state = activeShift();
		const create = vi.fn();
		const update = vi.fn();
		const timer = new ClockActions(state, { create, update }, async () => {
			state.tenantId = newId();
			return { lat: 47.136812, lng: 7.246734, accuracyM: 10 };
		});
		await timer.clockOut();
		expect(update).not.toHaveBeenCalled();
		expect(create).not.toHaveBeenCalled();
	});
});

it('submits the week that was selected before clocking out', async () => {
	const state = activeShift();
	const create = vi.fn();
	const clock = {
		async clockOut() {
			state.selected = '2026-11-24';
		},
	};
	const weeks = new WeekActions(state, { create, update: vi.fn(), remove: vi.fn() }, clock);
	await weeks.submitWeek();
	expect(create).toHaveBeenCalledWith(expect.objectContaining({ userId: state.me, weekStart: '2026-11-16' }));
});

it('edits the selected day and an overnight entry through the same demo repositories', async () => {
	const { db, api, as, context } = setup();
	const user = as('besi@stille.ch', 'Stille Physio');
	const tracking = new TimeTracking({
		api,
		changes: db,
		session: { tenantId: context.tenantId(), user, can: context.can },
		sync: null,
	});
	tracking.selected = '2026-02-11';
	await tracking.blocks.addBlock({ from: '23:30', to: '00:30', note: ' Night ', kind: 'work' });
	await tracking.days.setNote(' Night shift ');
	await tracking.resource.reload();
	expect(tracking.dayOf(tracking.selected)?.note).toBe('Night shift');
	const [block] = tracking.blocksOf(tracking.selected);
	expect(block.note).toBe('Night');
	expect(toCalendarDate(block.endsAt!)).toBe('2026-02-12');
	await tracking.days.setKind('off');
	await tracking.resource.reload(true);
	expect(tracking.dayOf(tracking.selected)).toMatchObject({ kind: 'off', half: false, note: 'Night shift' });
});
