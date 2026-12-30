import { describe, expect, it } from 'vitest';
import { changeReserve, type ReserveCandidate } from '../src/spitex/spitex-reserve.ts';

const candidates: ReserveCandidate[] = [
	{ userId: 'A', status: 'pending' },
	{ userId: 'B', status: 'pending' },
];
const current = {
	revision: 8,
	sourceLabel: 'Springer',
	reserveState: 'open' as const,
	status: 'planned',
	assigneeId: null,
	eligibleUserIds: ['A', 'B'],
	candidates,
};
describe('ordered Spitex reserve', () => {
	it('only assigns after the first pending candidate is explicitly confirmed', () => {
		expect(changeReserve(current, { action: 'confirm', revision: 8, userId: 'B' }).ok).toBe(false);
		const declined = changeReserve(current, { action: 'decline', revision: 8, userId: 'A' });
		expect(declined).toMatchObject({ ok: true, assigneeId: null, reserveState: 'open' });
		if (!declined.ok) throw Error('expected decline');
		const next = { ...current, ...declined, revision: 9 };
		expect(changeReserve(next, { action: 'decline', revision: 8, userId: 'A' })).toMatchObject({
			ok: true,
			changed: false,
		});
		expect(changeReserve(next, { action: 'confirm', revision: 8, userId: 'B' }).ok).toBe(false);
		expect(changeReserve(next, { action: 'confirm', revision: 9, userId: 'B' })).toMatchObject({
			ok: true,
			assigneeId: 'B',
			reserveState: 'confirmed',
		});
	});
	it('preserves imported open reserves and rejects duplicates, self-assignment and inactive staff', () => {
		expect(changeReserve(current, { action: 'save', revision: 8, userIds: [] })).toMatchObject({
			ok: true,
			reserveState: 'open',
		});
		expect(
			changeReserve({ ...current, sourceLabel: null }, { action: 'save', revision: 8, userIds: [] }),
		).toMatchObject({ ok: true, reserveState: null });
		for (const userIds of [['A', 'A'], ['C'], ['owner']])
			expect(changeReserve({ ...current, assigneeId: 'owner' }, { action: 'save', revision: 8, userIds }).ok).toBe(
				false,
			);
		expect(
			changeReserve({ ...current, eligibleUserIds: ['B'] }, { action: 'confirm', revision: 8, userId: 'A' }).ok,
		).toBe(false);
		expect(changeReserve({ ...current, status: 'cancelled' }, { action: 'decline', revision: 8, userId: 'A' }).ok).toBe(
			false,
		);
	});

	it('lets planners claim an empty queue or take their turn in a queue', () => {
		const claim = { action: 'claim', userId: 'B', revision: 8 } as const;
		expect(changeReserve(current, claim)).toEqual({ ok: false, reason: 'conflict' });
		expect(changeReserve({ ...current, candidates: [] }, claim)).toMatchObject({
			ok: true,
			assigneeId: 'B',
			reserveState: null,
		});
		const afterDecline = { ...current, candidates: [{ userId: 'A', status: 'declined' as const }, candidates[1]] };
		expect(changeReserve(afterDecline, claim)).toMatchObject({ ok: true, assigneeId: 'B', reserveState: 'confirmed' });
		expect(changeReserve({ ...afterDecline, eligibleUserIds: ['A'] }, claim)).toEqual({ ok: false, reason: 'invalid' });
		expect(changeReserve({ ...afterDecline, assigneeId: 'A' }, claim)).toEqual({ ok: false, reason: 'conflict' });
		expect(changeReserve({ ...afterDecline, status: 'done' }, claim)).toEqual({ ok: false, reason: 'conflict' });
	});
	it('retains refusals when the planner reorders the pending list and accepts unchanged retries', () => {
		const input = { ...current, candidates: [{ userId: 'A', status: 'declined' as const }, candidates[1]] };
		const save = { action: 'save', userIds: ['B', 'A'], revision: 8 } as const;
		expect(changeReserve(input, save)).toMatchObject({
			changed: true,
			candidates: [input.candidates[1], input.candidates[0]],
		});
		expect(changeReserve({ ...input, revision: 9 }, save)).toEqual({ ok: false, reason: 'conflict' });
		expect(changeReserve({ ...input, revision: 9 }, { ...save, userIds: ['A', 'B'] })).toMatchObject({
			ok: true,
			changed: false,
		});
	});
});
