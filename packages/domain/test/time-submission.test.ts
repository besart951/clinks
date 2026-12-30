import assert from 'node:assert/strict';
import { it } from 'vitest';
import { changesVacation, weekDecision } from '../src/time/submission.ts';

const submitted = { weekStart: '2026-11-30', status: 'submitted', userId: 'member' };
const approved = { ...submitted, status: 'approved' };
it('a decision belongs to the submitted person and week', () => {
	assert.equal(weekDecision(null, submitted, 'member', false), 'write');
	assert.equal(weekDecision(null, submitted, 'other', true), 'deny');
	assert.equal(weekDecision(submitted, submitted, 'member', false), 'deny');
	assert.equal(weekDecision(null, approved, 'lead', true), 'deny');
	assert.equal(weekDecision(submitted, approved, 'member', false), 'deny');
	assert.equal(weekDecision(submitted, approved, 'lead', true), 'approve');
	for (const change of [{ userId: 'other' }, { weekStart: '2026-12-07' }]) {
		assert.equal(weekDecision(submitted, { ...approved, ...change }, 'lead', true), 'deny');
	}
	assert.equal(weekDecision(submitted, null, 'member', false), 'write');
	assert.equal(weekDecision(approved, null, 'member', false), 'deny');
	assert.equal(weekDecision(approved, null, 'lead', true), 'write');
});
it('allows notes on approved leave while protecting the booking', () => {
	const leave = { date: '2026-11-30', half: true, kind: 'vacation', vacationRequestId: 'approved' };
	assert.equal(changesVacation(null, leave), true);
	assert.equal(changesVacation(leave, null), true);
	const annotated = { ...leave, note: 'Test' };
	assert.equal(changesVacation(leave, annotated), false);
	for (const change of [{ half: false }, { date: '2026-12-01' }, { kind: 'off' }, { vacationRequestId: 'other' }]) {
		assert.equal(changesVacation(leave, { ...leave, ...change }), true);
	}
});
