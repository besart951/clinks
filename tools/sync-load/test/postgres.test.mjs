import assert from 'node:assert/strict';
import { test } from 'node:test';
import { difference } from '../postgres.mjs';

const before = {
	time: 100,
	generation: 'resetA/0',
	groups: { lookup: { calls: '102', exec_ms: 20.25 }, replication: { total_bytes: '400' } },
};
const end = {
	time: 60101,
	generation: 'resetA/0',
	groups: { lookup: { calls: '112', exec_ms: 23 }, replication: { total_bytes: '420' } },
};

test('PostgreSQL windows exclude setup and retain fractional timings and bigint counter differences', () => {
	assert.deepEqual(difference(before, end), {
		elapsedMs: 60001,
		lookup: { calls: 10, exec_ms: 2.75 },
		replication: { total_bytes: 20 },
	});
});

test('invalid PostgreSQL samples cannot silently report savings', () => {
	for (const generation of ['resetB/0', 'resetA/1'])
		assert.throws(() => difference(before, { ...end, generation }), /reset or statements evicted/);
	for (const total_bytes of ['399', 'n/a', undefined])
		assert.throws(
			() => difference(before, { ...end, groups: { ...end.groups, replication: { total_bytes } } }),
			/Invalid counter/,
		);
	assert.throws(() => difference(before, { ...end, groups: {} }), /Invalid counter/);
});
