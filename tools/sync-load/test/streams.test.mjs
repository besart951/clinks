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

test('a planning account must never receive a task even from its own tenant', async (t) => {
	const send = mockStream(t);
	const planning = { userId: 'planning', tasks: [], rows: { tasks: [], parties: ['p'], appointments: ['t'] } };
	const pending = connect([planning], 'default', {});
	send(row('a'));
	await assert.rejects(pending, /Unexpected tasks/);
});

test('mixed checkpoints wait for contact notes and appointments even without tasks', async (t) => {
	const send = mockStream(t);
	const planning = { userId: 'planning', tasks: [], rows: { tasks: [], parties: ['p'], appointments: ['t'] } };
	const receive = t.mock.fn();
	let ready = false;
	const pending = connect([planning], 'default', { receive }).then((result) => {
		ready = true;
		return result;
	});
	send({ data: { data: [{ op: 'PUT', object_type: 'parties', object_id: 'p', data: { notes: 'note' } }] } });
	send(checkpoint);
	await setImmediate();
	assert.equal(ready, false);
	send({ data: { data: [{ op: 'PUT', object_type: 'appointments', object_id: 't', data: { title: 'visit' } }] } });
	send(checkpoint);
	const connections = await pending;
	assert.deepEqual(
		receive.mock.calls.map(({ arguments: args }) => [args[0], args[3]]),
		[
			['note', 'p'],
			['visit', 't'],
		],
	);
	await connections.close();
});

test('a 429 rejects the stage without retrying the rejected stream', async (t) => {
	const request = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 429 }));
	await assert.rejects(connect([user], 'default', {}), /PowerSync HTTP 429/);
	assert.equal(request.mock.callCount(), 1);
});
