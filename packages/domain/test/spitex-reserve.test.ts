import { describe, expect, it } from 'vitest';
import { changeReserve, type ReserveCandidate } from '../src/spitex-reserve.ts';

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
});
