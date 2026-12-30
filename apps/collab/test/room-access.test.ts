import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accessIntervalMs } from '../src/connection-access.ts';
import { roomAccess, type Membership } from '../src/room-access.ts';
import { planningRooms } from '../src/room-store.ts';
import { maxRoomBytes } from '../src/room-size.ts';

const identity = { userId: 'alex', tenantId: 'one', familyId: 'session', exp: 3600 };
const reader: Membership = { planner: true, kind: 'custom', permissions: ['planner.read'] };
const editor: Membership = { ...reader, permissions: [...reader.permissions, 'planner.write'] };
function setup() {
	let membership: Membership | null = reader;
	let time = 0;
	let reads = 0;
	const authenticate = roomAccess(
		async (token) => {
			if (token !== 'valid') throw Error('invalid');
			return identity;
		},
		async (subject) => {
			assert.deepEqual(subject, identity);
			reads++;
			return membership;
		},
		() => time,
	);
	return {
		authenticate,
		checks: () => reads,
		change(next: Membership | null) {
			membership = next;
			time += accessIntervalMs;
		},
	};
}
test('verifies the token and matches the exact tenant before looking up a role', async () => {
	const { authenticate, checks } = setup();
	await assert.rejects(authenticate('invalid', 'planner/one'), /invalid/);
	for (const room of ['planner/two', 'planner/one/more', 'other/one']) {
		await assert.rejects(authenticate('valid', room), /forbidden/);
	}
	assert.equal(checks(), 0);
});
test('refreshes each connection independently and releases no session identifier to the document', async () => {
	const { authenticate, change, checks } = setup();
	const first = await authenticate('valid', 'planner/one');
	assert.equal('familyId' in first, false);
	assert.equal(await first.canWrite(), false);
	change(editor);
	assert.equal(await first.canWrite(), true);
	const second = await authenticate('valid', 'planner/one');
	assert.equal(await second.canWrite(), true);
	assert.equal(checks(), 3);
	for (const state of [null, { ...editor, planner: false }, { ...reader, permissions: [] }]) {
		change(state);
		await assert.rejects(first.canWrite(), /forbidden/);
		await assert.rejects(second.canWrite(), /forbidden/);
	}
});
test('checks the room name and the byte limit for delayed storage and loading', async () => {
	const rows = new Map<string, Uint8Array>();
	const scope = { userId: 'alex', tenantId: 'one' };
	const rooms = planningRooms({
		async read({ tenantId }) {
			return rows.get(tenantId) ?? null;
		},
		async write({ tenantId }, state) {
			rows.set(tenantId, state);
		},
	});
	const document = new Uint8Array([1, 2]);
	assert.equal(await rooms.load('planner/one', scope), null);
	await rooms.save('planner/one', scope, document);
	assert.throws(() => rooms.load('planner/two', scope), /forbidden/);
	assert.throws(() => rooms.save('planner/two', scope, document), /forbidden/);
	assert.throws(() => rooms.save('planner/one', scope, new Uint8Array(maxRoomBytes + 1)), /storage limit/);
	assert.deepEqual(await rooms.load('planner/one', scope), document);
	assert.equal(rows.size, 1);
});
