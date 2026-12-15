import assert from 'node:assert/strict';
import { test } from 'node:test';
import { profiles, roleProfiles, schedule } from '../scenario.mjs';

const users = Array.from({ length: 100 }, (_, userId) => {
	const tenantId = userId % 10;
	return { userId, tenantId, tasks: Array.from({ length: 12 }, (_, i) => tenantId + '-' + i) };
});

test('all profiles schedule identical API traffic and distinct markers', () => {
	const markers = new Set();
	for (const profile of new Set([...profiles, ...roleProfiles])) {
		const calls = schedule(users, profile);
		const writes = calls.filter((call) => call.id);
		assert.equal(calls.length, 600);
		assert.equal(writes.length, 120);
		assert.equal(new Set(writes.map((call) => call.id)).size, 120);
		assert.equal(new Set(writes.map((call) => call.user.userId)).size, 100);
		assert.equal(new Set(calls.filter((call) => !call.id).map((call) => call.user.userId)).size, 100);
		for (const write of writes) markers.add(write.title);
	}
	assert.equal(markers.size, 480);
});

test('bad fixtures fail before generating traffic', () => {
	assert.throws(() => schedule(users.slice(1), 'default'));
	assert.throws(() =>
		schedule(
			users.map((u) => ({ ...u, tasks: ['same'] })),
			'default',
		),
	);
	assert.throws(() => schedule(users, 'unknown'));
});
