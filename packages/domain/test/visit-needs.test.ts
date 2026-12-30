import assert from 'node:assert/strict';
import { it } from 'vitest';
import { nextVisitNeedStart, visitNeedDays } from '../src/spitex/visit-needs.ts';
import { partyVisitLabel } from '../src/contacts/party.ts';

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

it('supports arbitrary day intervals and ignores individual week boundaries', () => {
	const period = { startsOn: '2027-03-25', endsOn: '2027-04-10', weekdays: [] };
	for (const step of [1, 2, 3, 4, 5, 6, 7, 8, 14, 30, 120]) {
		const need = { ...period, intervalDays: step };
		assert.equal(visitNeedDays(need).length, Math.floor(16 / step) + 1);
	}
	const need = { ...period, intervalDays: 8 };
	assert.deepEqual(visitNeedDays(need), ['2027-03-25', '2027-04-02', '2027-04-10']);
	assert.equal(nextVisitNeedStart(need, '2027-04-11'), '2027-04-18');
	for (const step of [-1, 0, 1.5, 32768]) {
		assert.deepEqual(visitNeedDays({ ...period, intervalDays: step }), []);
		assert.deepEqual(visitNeedDays({ ...period, intervalWeeks: step, weekdays: [2] }), []);
	}
});

it('anchors alternate weeks to the first matching week and continues within a partial week', () => {
	const need = { startsOn: '2026-12-25', endsOn: '2027-01-13', intervalWeeks: 2, weekdays: [1, 4] };
	assert.deepEqual(visitNeedDays(need), ['2026-12-28', '2026-12-31', '2027-01-11']);
	const startsOn = nextVisitNeedStart(need, '2026-12-01');
	assert.equal(startsOn, '2027-01-14');
	assert.deepEqual(visitNeedDays({ ...need, startsOn, endsOn: '2027-01-29' }), [
		'2027-01-14',
		'2027-01-25',
		'2027-01-28',
	]);
	assert.equal(nextVisitNeedStart(need, '2027-01-15'), '2027-01-25');
	assert.equal(nextVisitNeedStart(need, '2027-01-21'), '2027-01-25');
	assert.deepEqual(visitNeedDays({ ...need, intervalDays: 5 }), []);
});

it('shows both the person and the activity without repeating old name-only titles', () => {
	assert.equal(partyVisitLabel({ kind: 'spitex', title: 'Einkaufen' }, 'Lena Muster'), 'Lena Muster · Einkaufen');
	assert.equal(partyVisitLabel({ kind: 'spitex', title: 'Lena Muster' }, 'Lena Muster'), 'Lena Muster');
});
