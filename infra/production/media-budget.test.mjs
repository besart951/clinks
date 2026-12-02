import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarize } from './media-budget.mjs';

const row = (cost) => ({
	tenantId: '00000000-0000-4000-8000-000000000001',
	month: '2026-12',
	budgetRappen: 1000,
	costsRappen: { storage: 100, delivery: cost, encoding: 20, backup: 30 },
});
test('includes every component and warns at the exact budget percentages', () => {
	for (const [cost, level] of [
		[549, 'ok'],
		[550, 'warning'],
		[749, 'warning'],
		[750, 'critical'],
	])
		assert.equal(summarize([row(cost)])[0].level, level);
});
test('rejects duplicates, missing or negative charges and misleading thresholds', () => {
	assert.throws(() => summarize([row(150), row(200)]));
	assert.throws(() => summarize([row(-1)]));
	assert.throws(() => summarize([{ ...row(5), costsRappen: { storage: 1 } }]));
	assert.throws(() => summarize([], 90, 70));
});
