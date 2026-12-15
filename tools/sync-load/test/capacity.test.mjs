import assert from 'node:assert/strict';
import { test } from 'node:test';
import { capacityPlan, stable } from '../capacity.mjs';
import { Deliveries } from '../results.mjs';

function teamUsers(size) {
	return Array.from({ length: size }, (_, userId) => {
		const tenantId = Math.floor(userId / 10);
		const ids = (prefix) => Array.from({ length: 4 }, (_, i) => [tenantId, prefix, i].join('-'));
		const tasks = userId % 10 < 5 ? ids('task') : [];
		return { tenantId, userId, tasks, rows: { tasks, parties: ids('party'), appointments: ids('appointment') } };
	});
}

test('fixed and scaled profiles keep ten accounts per team and use unique final states', () => {
	for (const size of [100, 250, 500]) {
		for (const profile of ['fixed', 'scaled']) {
			const { calls, step, wave } = capacityPlan(teamUsers(size), profile, size);
			const writes = calls.filter((c) => c.id);
			assert.equal(calls.length * step, 60000);
			assert.equal(writes.length, profile === 'fixed' ? 120 : size * 1.2);
			assert.equal(wave.length, size / 5);
			assert.ok(wave.every((u) => !u.tasks.length));
			assert.equal(new Set(writes.map((w) => w.id)).size, writes.length);
			assert.equal(new Set(writes.map((w) => w.title)).size, writes.length);
			for (const { table, recipients, user, id } of writes) {
				assert.equal(recipients.length, table === 'tasks' ? 5 : 10);
				assert.ok(recipients.includes(user));
				assert.ok(recipients.every((p) => p.tenantId === user.tenantId && p.rows[table].includes(id)));
			}
			if (size === 100 || profile === 'scaled')
				assert.equal(
					writes.reduce((n, w) => n + w.recipients.length - 1, 0),
					(size / 10) * 88,
				);
		}
	}
});

test('an incomplete or malformed stage cannot run', () => {
	const users = teamUsers(100);
	assert.throws(() => capacityPlan(users, 'fixed', 250));
	assert.throws(() => capacityPlan(users, 'other', 100));
	users[1] = users[0];
	assert.throws(() => capacityPlan(users, 'scaled', 100));
});

test('after reconnect, a replay is distinct from a first delivery during drain', () => {
	const [sender, a, b] = teamUsers(3);
	const d = new Deliveries();
	d.expect('a', sender, [sender, a, b], 100, 'row');
	assert.throws(() => d.receive('a', a, 101, 'other'));
	d.receive('a', a, 201, 'row');
	d.restarting([a, b]);
	d.receive('a', a, 203, 'row');
	assert.equal(d.catchUp(202), null);
	d.receive('a', b, 215, 'row');
	assert.equal(d.catchUp(202), 13);
	assert.equal(d.report().count, 2);
	assert.equal(d.report().replays, 1);
	assert.equal(d.report().duplicates, 0);
	d.receive('a', a, 216, 'row');
	assert.equal(d.report().duplicates, 1);
});

test('technical completion and the one-second sync objective are separate', () => {
	const result = {
		connections: 100,
		reconnected: 20,
		reads: { count: 480, p95Ms: 1000 },
		writes: { count: 120, p95Ms: 120 },
		sync: { expected: 880, count: 880, p95Ms: 4500, duplicates: 0, outstanding: 0 },
	};
	assert.ok(stable(result));
	for (const change of [
		{ errors: 1 },
		{ timeouts: 1 },
		{ reconnected: 19 },
		{ writes: { count: 120, p95Ms: 1001 } },
		{ sync: { ...result.sync, count: 879 } },
		{ sync: { ...result.sync, duplicates: 1 } },
	])
		assert.ok(!stable({ ...result, ...change }));
});

test('a reconnect cannot turn an unauthorised delivery into a replay', () => {
	const [sender, authorised, other] = teamUsers(3);
	const d = new Deliveries();
	d.expect('write', sender, [sender, authorised], 0, 'id');
	d.restarting([other]);
	assert.throws(() => d.receive('write', other, 1, 'id'), /Unexpected recipient/);
	assert.equal(d.report().outstanding, 1);
});
