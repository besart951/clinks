import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { dayLoad, dayTargetMinutes, overloadMinutes, workHours } from '../src/lib/features/spitex/load.ts';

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
