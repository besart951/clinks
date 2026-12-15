import { roleStreams } from './role.mjs';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
const selected = ['system', 'directory', 'tasks', 'task_comments', 'notifications'];

export function subscription(user, profile) {
	const body = { buckets: [], include_checksum: true, raw_data: true, client_id: user.userId, parameters: {} };
	if (profile === 'role') body.parameters.watch_access = '1';
	if (profile === 'five' || profile === 'role')
		body.streams = {
			include_defaults: false,
			subscriptions: (profile === 'role' ? roleStreams : selected).map((stream) => ({
				stream,
				parameters: null,
				override_priority: null,
			})),
		};
	return body;
}

async function subscribe(user, profile, tracker, signal, ready) {
	const res = await fetch('http://powersync:8080/sync/stream', {
		method: 'POST',
		redirect: 'error',
		headers: {
			authorization: 'Token ' + user.token,
			accept: 'application/x-ndjson',
			'content-type': 'application/json',
		},
		body: JSON.stringify(subscription(user, profile)),
		signal,
	});
	if (!res.ok) throw Error('PowerSync HTTP ' + res.status);
	const initial = new Set(user.tasks);
	const lines = createInterface({ input: Readable.fromWeb(res.body) });
	for await (const line of lines) {
		if (!line.trim()) continue;
		const msg = JSON.parse(line);
		if (msg.error) throw Error('PowerSync ' + msg.error.code);
		for (const op of msg.data?.data ?? []) {
			if (op.object_type !== 'tasks' || op.op !== 'PUT') continue;
			if (!user.tasks.includes(op.object_id)) throw Error('Unexpected task');
			initial.delete(op.object_id);
			const data = typeof op.data === 'string' ? JSON.parse(op.data) : op.data;
			tracker.receive(data.title, user, performance.now());
		}
		if (msg.checkpoint_complete && !initial.size) ready();
	}
	if (!signal.aborted) throw Error('PowerSync disconnected');
}
// The load window starts only when every client has received all of its initial tasks and a complete checkpoint.
export async function connect(peers, profile, sync) {
	const controller = new AbortController();
	const ready = peers.map(() => Promise.withResolvers());
	let failure;
	const streams = peers.map((user, i) =>
		subscribe(user, profile, sync, controller.signal, ready[i].resolve).catch((error) => {
			if (!controller.signal.aborted) {
				failure = error;
				controller.abort();
			}
		}),
	);
	function check() {
		if (failure) throw failure;
	}
	async function close() {
		controller.abort();
		await Promise.allSettled(streams);
	}
	const timeout = AbortSignal.timeout(90000);
	try {
		await Promise.race([
			Promise.all(ready.map((d) => d.promise)),
			...streams,
			new Promise((_, reject) => timeout.addEventListener('abort', () => reject(Error('Checkpoint timeout')))),
		]);
		check();
		return { check, close };
	} catch (error) {
		await close();
		throw error;
	}
}
