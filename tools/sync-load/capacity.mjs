import { setTimeout as sleep } from 'node:timers/promises';
import { loadMs, intervalMs, drainMs } from './scenario.mjs';
import { connect } from './streams.mjs';

export const sizes = [100, 250, 500];
const tables = ['tasks', 'parties', 'appointments'];

export function capacityPlan(users, profile, size) {
	if (!sizes.includes(size) || users.length !== size || !['fixed', 'scaled'].includes(profile))
		throw Error('Invalid capacity profile');
	const teams = [...Map.groupBy(users, (u) => u.tenantId).values()];
	if (
		teams.length !== size / 10 ||
		new Set(users.map((u) => u.userId)).size !== size ||
		teams.some((t) => t.length !== 10 || t.filter((u) => u.tasks.length).length !== 5)
	)
		throw Error('Incomplete teams');
	const wave = teams.flatMap((team) => team.filter((u) => !u.tasks.length).slice(-2));
	const step = intervalMs / (profile === 'scaled' ? size / 100 : 1);
	const changed = new Set();
	let read = 0,
		write = 0;
	const calls = Array.from({ length: loadMs / step }, (_, i) => {
		if (i % 5) return { user: users[read++ % size] };
		const team = teams[write % teams.length];
		const round = Math.floor(write / teams.length);
		const table = tables[(round + (write % teams.length)) % tables.length];
		const eligible = team.filter((u) => u.rows[table].length);
		const user = eligible[round % eligible.length];
		const id = user.rows[table][Math.floor(round / 3)];
		if (!id || changed.has(id)) throw Error('Missing or repeated final state');
		changed.add(id);
		return { user, id, table, title: 'capacity-' + write++, recipients: eligible };
	});
	return { wave, step, calls };
}

// Keep the request clock running while one cohort reconnects from an empty cache.
export async function withWave(users, wave, sync) {
	const deadline = performance.now() + 90000;
	const remaining = () => {
		const ms = Math.floor(deadline - performance.now());
		if (ms <= 0) throw Error('Checkpoint timeout');
		return ms;
	};
	// Liveness can precede replication. Verify a complete lead checkpoint before opening the cohort.
	await sleep(5000);
	const probe = await connect([users.find((u) => u.tasks.length)], 'default', sync, remaining());
	await probe.close();
	const selected = new Set(wave);
	const regular = await connect(
		users.filter((u) => !selected.has(u)),
		'default',
		sync,
		remaining(),
	);
	console.error('Initial checkpoints confirmed:', users.length - wave.length, 'of', users.length);
	let cohort, pending, failure, reconnectMs;
	try {
		cohort = await connect(wave, 'default', sync, remaining());
	} catch (error) {
		await regular.close();
		throw error;
	}
	async function restart() {
		const start = performance.now();
		cohort.check();
		await cohort.close();
		sync.restarting(wave);
		cohort = await connect(wave, 'default', sync, loadMs / 2 + drainMs);
		reconnectMs = performance.now() - start;
	}
	return {
		reconnect() {
			pending = restart().catch((error) => {
				failure = error;
			});
		},
		check() {
			if (failure) throw failure;
			regular.check();
			cohort.check();
		},
		status() {
			return { reconnected: reconnectMs === undefined ? 0 : wave.length, reconnectMs: reconnectMs ?? null };
		},
		async close() {
			await regular.close();
			await pending;
			await cohort.close();
		},
	};
}

export function stable(result) {
	return (
		!result.errors &&
		!result.timeouts &&
		!result.sync.outstanding &&
		!result.sync.duplicates &&
		result.sync.count === result.sync.expected &&
		result.reconnected === result.connections / 5 &&
		result.reads.count === (result.profile === 'scaled' ? result.connections / 100 : 1) * 480 &&
		result.writes.count === result.reads.count / 4 &&
		result.sync.expected > 0 &&
		result.reads.p95Ms <= 1000 &&
		result.writes.p95Ms <= 1000
	);
}
