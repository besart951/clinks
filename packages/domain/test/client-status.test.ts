import assert from 'node:assert/strict';
import { it } from 'vitest';
import {
	changedNeedClient,
	newVisitClient,
	canPlanNeed,
	canPlanVisit,
	clientStatuses,
	isClientStatus,
	isOffered,
} from '../src/contacts/client-status.ts';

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

it('checks a switch from a meeting to care even for the same client', () => {
	const visit = { kind: 'spitex', partyId: 'client' };
	assert.equal(newVisitClient(null, visit), 'client');
	assert.equal(newVisitClient({ ...visit, kind: 'meeting' }, visit), 'client');
	assert.equal(newVisitClient(visit, visit), undefined);
	assert.equal(newVisitClient(visit, { ...visit, kind: 'meeting' }), undefined);
	assert.equal(newVisitClient(visit, { ...visit, partyId: 'other' }), 'other');
});

it('rechecks recurring care on a client or period change', () => {
	const need = { partyId: 'client', startsOn: '2026-10-15', endsOn: '2027-01-03' };
	assert.equal(changedNeedClient(null, need), 'client');
	assert.equal(changedNeedClient(need, { ...need }), undefined);
	for (const change of [{ startsOn: '2026-10-17' }, { endsOn: '2027-02-03' }, { partyId: 'other' }]) {
		const next = { ...need, ...change };
		assert.equal(changedNeedClient(need, next), next.partyId);
	}
});
