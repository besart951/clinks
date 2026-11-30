import assert from 'node:assert/strict';
import { it } from 'vitest';
import { canPlanNeed, canPlanVisit, clientStatuses, isClientStatus, isOffered } from '../src/client-status.ts';

it('plans visits for inquiries and active clients, needs only for active ones', () => {
	assert.deepEqual(clientStatuses.filter(canPlanVisit), ['inquiry', 'active']);
	assert.deepEqual(clientStatuses.filter(canPlanNeed), ['active']);
	assert.equal(canPlanVisit(null), true, 'no status yet counts as active');
});

it('keeps ended clients out of the pickers, paused ones and those in hospital in', () => {
	assert.deepEqual(
		clientStatuses.filter((status) => !isOffered(status)),
		['ended'],
	);
	assert.equal(isClientStatus('hospital'), true);
	assert.equal(isClientStatus('Im Spital'), false);
});
