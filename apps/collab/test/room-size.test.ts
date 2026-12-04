import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyUpdate, Doc, encodeStateAsUpdate } from 'yjs';
import { RoomSize } from '../src/room-size.ts';

test('accounts for pending writes, counts replays once and retains the accepted state', () => {
	const live = new Doc();
	const first = new Doc();
	const second = new Doc();
	try {
		first.getText('a').insert(0, 'a'.repeat(180));
		second.getText('b').insert(0, 'b'.repeat(180));
		const a = encodeStateAsUpdate(first);
		const b = encodeStateAsUpdate(second);
		const room = new RoomSize(live, 300);
		const connection = {};
		room.reserve(connection, a);
		assert.throws(() => room.reserve({}, b), /storage limit/);
		applyUpdate(live, a);
		room.release(connection);
		room.reserve(connection, a);
		room.release(connection);
		assert.equal(live.getText('a').length, 180);
		assert.equal(live.getText('b').length, 0);
	} finally {
		live.destroy();
		first.destroy();
		second.destroy();
	}
});
