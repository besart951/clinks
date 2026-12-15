import { setTimeout as sleep } from 'node:timers/promises';
import { monitor } from './postgres.mjs';
import { sessions } from './fixtures.mjs';
import { latency, Deliveries } from './results.mjs';
import { connect } from './streams.mjs';
import { schedule, loadMs, intervalMs, drainMs } from './scenario.mjs';

async function waitUntil(deadline) {
	const remaining = deadline - performance.now();
	if (remaining > 0) await sleep(remaining);
}

async function request({ user, id, title }, peers, sync, metrics) {
	const started = performance.now();
	const headers = { authorization: 'Bearer ' + user.token, 'content-type': 'application/json' };
	const options = { headers, signal: AbortSignal.timeout(10000), redirect: 'error' };
	if (id) {
		sync.expect(title, user, peers, started);
		options.method = 'POST';
		options.body = JSON.stringify({ ops: [{ op: 'PATCH', table: 'tasks', id, data: { title } }] });
	}
	try {
		const response = await fetch('http://api:8787' + (id ? '/sync/write' : '/me'), options);
		const result = await response.json();
		if (!response.ok || (id && result.applied !== 1)) throw Error('API ' + response.status);
		(id ? metrics.writes : metrics.reads).push(performance.now() - started);
	} catch (error) {
		if (error.name === 'TimeoutError') metrics.timeouts++;
		else {
			metrics.errors++;
			if (metrics.errors === 1) console.error('Request failed', error.message);
		}
	}
}

async function run(profile, stats) {
	const users = await sessions();
	const calls = schedule(users, profile);
	const peers = profile === 'control' ? [] : users;
	const sync = new Deliveries();
	const metrics = { reads: [], writes: [], errors: 0, timeouts: 0 };
	const connections = await connect(peers, profile, sync);
	try {
		if (stats) await sleep(1500);
		const before = await stats?.snapshot();
		console.log('start');
		const start = performance.now();
		const requests = [];
		for (const [i, call] of calls.entries()) {
			await waitUntil(start + i * intervalMs);
			connections.check();
			requests.push(request(call, peers, sync, metrics));
		}
		await waitUntil(start + loadMs);
		console.log('stop');
		const actualLoadMs = performance.now() - start;
		const outstandingAtEnd = sync.report().outstanding;
		const end = await stats?.snapshot();
		await Promise.all(requests);
		if (peers.length) await waitUntil(start + loadMs + drainMs);
		connections.check();
		return {
			profile,
			connections: peers.length,
			loadMs: actualLoadMs,
			elapsedMs: performance.now() - start,
			reads: latency(metrics.reads),
			writes: latency(metrics.writes),
			errors: metrics.errors,
			timeouts: metrics.timeouts,
			outstandingAtEnd,
			sync: sync.report(),
			postgres: await stats?.report(before, end),
		};
	} finally {
		await connections.close();
	}
}
const [, , profile, mode] = process.argv;
const stats = mode === 'postgres' || mode === 'postgres-index' ? monitor(mode) : undefined;
try {
	await stats?.prepare();
	console.log(JSON.stringify(await run(profile, stats)));
} finally {
	await stats?.close();
}
