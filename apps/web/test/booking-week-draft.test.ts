import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { WeekDraft } from '../src/lib/features/booking/week-draft.svelte.ts';

const rule = (weekday: number, startMinute: number, endMinute: number) => ({
	weekday,
	startMinute,
	endMinute,
	validFrom: null,
	validUntil: null,
	bookableOnline: true,
});

describe('WeekDraft', () => {
	it('sums the hours per day and week and counts the days with blocks', () => {
		const draft = new WeekDraft([rule(1, 480, 720), rule(1, 780, 1020), rule(2, 480, 720)]);
		assert.equal(draft.minutesOf(1), 480);
		assert.equal(draft.totalMinutes, 720);
		assert.equal(draft.activeDays, 2);
		assert.deepEqual(draft.axis, { from: 360, to: 1320 });
	});

	it('brings a switched-off day back with its blocks', () => {
		const draft = new WeekDraft([rule(3, 600, 660)]);
		draft.setActive(3, false);
		assert.equal(draft.blocksOf(3).length, 0);
		draft.setActive(3, true);
		assert.deepEqual(
			draft.blocksOf(3).map((block) => [block.start, block.end]),
			[['10:00', '11:00']],
		);
		draft.setActive(4, true);
		assert.deepEqual(
			draft.blocksOf(4).map((block) => [block.start, block.end]),
			[['08:00', '12:00']],
		);
	});

	it('copies a day to the workdays or the whole week and applies templates', () => {
		const draft = new WeekDraft([rule(1, 480, 720), rule(6, 540, 600)]);
		draft.copyToWorkdays(1);
		assert.equal(draft.activeDays, 6);
		assert.deepEqual(
			draft.blocksOf(6).map((block) => block.start),
			['09:00'],
		);
		draft.copyToAll(1);
		assert.equal(draft.activeDays, 7);
		assert.equal(draft.blocksOf(6)[0].start, '08:00');
		draft.apply('split');
		assert.equal(draft.totalMinutes, 5 * 480);
		assert.equal(draft.valid, true);
		draft.apply('clear');
		assert.equal(draft.rows.length, 0);
	});

	it('widens the timeline to an early block and places it on it', () => {
		const draft = new WeekDraft([rule(1, 300, 420)]);
		assert.deepEqual(draft.axis, { from: 300, to: 1320 });
		const key = draft.rows[0].key;
		assert.deepEqual(draft.placement(key), { left: 0, width: (120 / 1020) * 100 });
	});
});
