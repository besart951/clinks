import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { connect } from '../streams.mjs';

const user = { userId: 'alice', tasks: ['a', 'b'] };
const checkpoint = { checkpoint_complete: { last_op_id: '10' } };
function row(id) {
	return { data: { data: [{ op: 'PUT', object_type: 'tasks', object_id: id, data: JSON.stringify({ title: id }) }] } };
}

function mockStream(t) {
	let output;
	t.mock.method(
		globalThis,
		'fetch',
		async (_url, { signal }) =>
			new Response(
				new ReadableStream({
					start(controller) {
						output = controller;
						signal.addEventListener('abort', () => controller.close());
					},
				}),
			),
	);
	return (message) => output.enqueue(new TextEncoder().encode(JSON.stringify(message) + '\n'));
}

test('waits for every task and a subsequent checkpoint before measuring', async (t) => {
	const send = mockStream(t);
	const receive = t.mock.fn();
	let ready = false;
	const pending = connect([user], 'default', { receive }).then((result) => {
		ready = true;
		return result;
	});
	send(row('a'));
	send(checkpoint);
	send(row('b'));
	await setImmediate();
	assert.equal(ready, false);
	send(checkpoint);
	const connections = await pending;
	assert.equal(receive.mock.callCount(), 2);
	connections.check();
	await connections.close();
});

test('an unexpected task stops the profile before requests are issued', async (t) => {
	const send = mockStream(t);
	const pending = connect([user], 'default', {});
	send(row('foreign'));
	await assert.rejects(pending, /Unexpected task/);
});
