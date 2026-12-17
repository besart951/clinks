import assert from 'node:assert/strict';
import { it } from 'vitest';
import { nextVisitNeedStart, visitNeedDays } from '../src/visit-needs.ts';
import { partyVisitLabel } from '../src/party.ts';

it('includes the selected local dates across the spring time change', () => {
	assert.deepEqual(visitNeedDays({ startsOn: '2027-03-27', endsOn: '2027-03-30', weekdays: [1, 7] }), [
		'2027-03-28',
		'2027-03-29',
	]);
	assert.deepEqual(visitNeedDays({ startsOn: '2027-03-27', endsOn: '2028-03-27', weekdays: [1] }), []);
});
it('plans every other calendar day across the weekend, DST and a month boundary', () => {
	const need = { startsOn: '2027-03-22', endsOn: '2027-04-04', intervalDays: 2 as const, weekdays: [] };
	assert.deepEqual(visitNeedDays(need), [
		'2027-03-22',
		'2027-03-24',
		'2027-03-26',
		'2027-03-28',
		'2027-03-30',
		'2027-04-01',
		'2027-04-03',
	]);
	assert.deepEqual(visitNeedDays({ ...need, endsOn: need.startsOn }), [need.startsOn]);
	assert.deepEqual(visitNeedDays({ ...need, weekdays: [1] }), []);
	assert.deepEqual(visitNeedDays({ ...need, intervalDays: null }), []);
	assert.equal(visitNeedDays({ ...need, endsOn: '2027-06-22' }).length, 47);
	assert.deepEqual(visitNeedDays({ ...need, endsOn: '2027-06-23' }), []);
});

it('continues on the first due day after the period, skipping elapsed days without resetting the rhythm', () => {
	const need = { startsOn: '2026-12-29', endsOn: '2026-12-31', intervalDays: 2 as const, weekdays: [] };
	assert.equal(nextVisitNeedStart(need, '2026-12-30'), '2027-01-02');
	assert.equal(nextVisitNeedStart({ ...need, endsOn: '2027-01-01' }, '2026-12-30'), '2027-01-02');
	assert.equal(nextVisitNeedStart(need, '2027-01-05'), '2027-01-06');
	assert.equal(nextVisitNeedStart(need, '2027-01-06'), '2027-01-06');
	assert.equal(nextVisitNeedStart({ ...need, intervalDays: null }, '2026-12-30'), '2027-01-01');
});

it('shows both the person and the activity without repeating old name-only titles', () => {
	assert.equal(partyVisitLabel({ kind: 'spitex', title: 'Einkaufen' }, 'Lena Muster'), 'Lena Muster · Einkaufen');
	assert.equal(partyVisitLabel({ kind: 'spitex', title: 'Lena Muster' }, 'Lena Muster'), 'Lena Muster');
});
