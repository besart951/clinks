import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectionAccess, accessIntervalMs } from '../src/connection-access.ts';

test('coalesces parallel checks, refreshes permissions and always enforces token expiry', async () => {
	let now = 1000;
	let checks = 0;
	const readWrite = connectionAccess(
		20,
		async () => ++checks === 1,
		() => now,
	);
	assert.deepEqual(await Promise.all([readWrite(), readWrite()]), [true, true]);
	assert.equal(await readWrite(), true);
	assert.equal(checks, 1);
	now += accessIntervalMs;
	assert.equal(await readWrite(), false);
	assert.equal(checks, 2);
	now = 20_000;
	await assert.rejects(readWrite(), /expired/);
});
