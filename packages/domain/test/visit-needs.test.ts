import assert from 'node:assert/strict';
import { it } from 'vitest';
import { visitNeedDays } from '../src/visit-needs.ts';
import { partyVisitLabel } from '../src/party.ts';

it('includes the selected local dates across the spring time change', () => {
	assert.deepEqual(visitNeedDays({ startsOn: '2027-03-27', endsOn: '2027-03-30', weekdays: [1, 7] }), [
		'2027-03-28',
		'2027-03-29',
	]);
	assert.deepEqual(visitNeedDays({ startsOn: '2027-03-27', endsOn: '2028-03-27', weekdays: [1] }), []);
});
it('shows both the person and the activity without repeating old name-only titles', () => {
	assert.equal(partyVisitLabel({ kind: 'spitex', title: 'Einkaufen' }, 'Lena Muster'), 'Lena Muster · Einkaufen');
	assert.equal(partyVisitLabel({ kind: 'spitex', title: 'Lena Muster' }, 'Lena Muster'), 'Lena Muster');
});
