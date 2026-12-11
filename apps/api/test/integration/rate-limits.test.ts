import assert from 'node:assert/strict';
import { afterAll, beforeAll, it } from 'vitest';
import { PostgresRateLimiter, pruneRateLimits } from '../../src/services/rate-limits.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
beforeAll(async () => {
	api = await startApi();
});
afterAll(async () => {
	await api?.stop();
});

const minute = 60_000;

it('counts attempts across API instances in fixed windows and keeps no plain subject', async () => {
	let now = new Date('2026-12-10T22:00:00Z');
	// Two instances on the same database, as behind a load balancer.
	const first = new PostgresRateLimiter(api.db, () => now);
	const second = new PostgresRateLimiter(api.db, () => now);
	const key = 'sign-in:email:anna@example.ch';

	assert.equal(await first.attempt(key, 3, minute), true);
	assert.equal(await second.attempt(key, 3, minute), true);
	assert.equal(await first.attempt(key, 3, minute), true);
	assert.equal(await second.attempt(key, 3, minute), false);
	assert.equal(await first.attempt(key, 3, minute), false);
	// Another subject and another limit are counted apart.
	assert.equal(await second.attempt('sign-in:email:beat@example.ch', 3, minute), true);
	assert.equal(await second.attempt('sign-in:ip:10.0.0.1', 1, minute), true);

	// Attempts racing for the last place: exactly as many get through as the limit allows.
	const raced = await Promise.all(
		Array.from({ length: 12 }, (_, i) => (i % 2 ? first : second).attempt('reset:ip:10.0.0.2', 5, minute)),
	);
	assert.equal(raced.filter(Boolean).length, 5);

	// The window is fixed: refused attempts do not extend it, and after it a new one opens.
	now = new Date(now.getTime() + minute);
	assert.equal(await first.attempt(key, 3, minute), true);

	const rows = await api.owner.selectFrom('auth.rateLimits').select(['key', 'count']).execute();
	assert.equal(rows.length, 4);
	assert.ok(rows.every((row) => row.key.length === 32 && !Buffer.from(row.key).toString('latin1').includes('example')));
	// A blocked key is not counted up without end.
	assert.ok(rows.every((row) => row.count <= 6));

	// Windows that ran out are removed; the open one stays.
	assert.equal(await pruneRateLimits(api.db, now), 3);
	assert.equal(await second.attempt(key, 3, minute), true);
});
