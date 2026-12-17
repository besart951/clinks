import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Deliveries, latency } from '../results.mjs';
import { resources } from '../resources.mjs';
import { labUrl } from '../fixtures.mjs';
import { subscription } from '../streams.mjs';

test('only generated database names on the private Compose service are accepted', () => {
	const env = { LAB_DB: 'load_clinksload' + 'a'.repeat(32), LAB_PASSWORD: 'b'.repeat(48) };
	assert.equal(new URL(labUrl({ ...env, DATABASE_URL: 'https://example.invalid' })).hostname, 'postgres');
	for (const LAB_DB of ['clinks', env.LAB_DB + '?host=other', undefined])
		assert.throws(() => labUrl({ ...env, LAB_DB }));
	assert.throws(() => labUrl({ ...env, LAB_PASSWORD: 'bad@remote' }));
});

test('explicit subscriptions exclude defaults only in the comparison profile', () => {
	const user = { userId: 'u' };
	assert.equal(subscription(user, 'default').streams, undefined);
	const { streams } = subscription(user, 'five');
	assert.equal(streams.include_defaults, false);
	assert.deepEqual(
		streams.subscriptions.map((entry) => entry.stream),
		['system', 'directory', 'tasks', 'task_comments', 'notifications'],
	);
});

test('latency uses nearest ranks and represents missing readings explicitly', () => {
	assert.deepEqual(latency([]), { count: 0, p50Ms: null, p95Ms: null, maxMs: null });
	assert.deepEqual(latency(Array.from({ length: 20 }, (_, i) => 20 - i)), {
		count: 20,
		p50Ms: 10,
		p95Ms: 19,
		maxMs: 20,
	});
});

test('distinct peers only, no inflation by sender echoes, stale rows or duplicates', () => {
	const users = Array.from({ length: 100 }, (_, i) => ({ userId: i, tenantId: Math.floor(i / 10) }));
	const deliveries = new Deliveries();
	for (let i = 0; i < 120; i++) deliveries.expect('task' + i, users[i % 100], users, 0);
	assert.throws(() => deliveries.expect('task0', users[0], users, 0));
	deliveries.receive('initial', users[1], 1);
	deliveries.receive('task0', users[0], 1);
	deliveries.receive('task0', users[1], 2);
	deliveries.receive('task0', users[1], 3);
	assert.throws(() => deliveries.receive('task0', users[10], 4));
	assert.deepEqual(deliveries.report(), {
		count: 1,
		p50Ms: 2,
		p95Ms: 2,
		maxMs: 2,
		expected: 1080,
		outstanding: 1079,
		duplicates: 1,
	});
});

test('total peak uses simultaneous readings and CPU uses elapsed time', () => {
	const reading = (at, cpuNs, ramMiB) => ({ at, cpuNs, ramMiB });
	const data = [
		{ api: reading(0, 0, 90), db: reading(0, 0, 10) },
		{ api: reading(2000, 1e9, 10), db: reading(2000, 2e9, 80) },
	];
	const { services, total } = resources(data);
	assert.equal(services.api.cores, 0.5);
	assert.deepEqual(total, { cores: 1.5, meanMiB: 95, peakMiB: 100 });
	assert.throws(() => resources([]));
	assert.throws(() => resources([data[0], data[0]]));
});

test('the lead receives its whole offline set with no defaults or unrelated modules', () => {
	const { streams, parameters } = subscription({ userId: 'test' }, 'role');
	assert.deepEqual(parameters, { watch_access: '1' });
	assert.deepEqual(subscription({ userId: 'test' }, 'default').parameters, {});
	const names = streams.subscriptions.map((s) => s.stream);
	assert.equal(streams.include_defaults, false);
	assert.equal(new Set(names).size, names.length);
	for (const name of ['parties', 'tasks', 'task_comments', 'spitex_planning', 'visit_services', 'work_time_blocks'])
		assert(names.includes(name), name);
	for (const name of ['invoices', 'physio_notes', 'mails']) assert(!names.includes(name), name);
});
