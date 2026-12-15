import { stable } from './capacity.mjs';
import { lead, roleStreams } from './role.mjs';
import { profiles, roleProfiles } from './scenario.mjs';
import { execFileSync, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { readStats, resources } from './resources.mjs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const revision = git('rev-parse', 'HEAD');
const dirty = Boolean(git('status', '--porcelain'));
const ids = execFileSync('docker', ['compose', 'ps', '-q'], { encoding: 'utf8' }).trim().split(/\s+/);
const containers = JSON.parse(execFileSync('docker', ['inspect', ...ids], { encoding: 'utf8' }));
const limits = {};
for (const item of containers) {
	const service = item.Config.Labels['com.docker.compose.service'];
	if (item.Config.Labels['com.docker.compose.project'] !== process.env.COMPOSE_PROJECT_NAME || !item.State.Running)
		throw Error('Unexpected container');
	limits[service] = {
		image: item.Config.Image,
		cores: item.HostConfig.NanoCpus / 1e9,
		ramMiB: item.HostConfig.Memory / 2 ** 20,
	};
}
if (Object.keys(limits).sort().join() !== 'api,collab,postgres,powersync') throw Error('Incomplete stack');

async function sample() {
	return Object.fromEntries(
		await Promise.all(
			containers.map(async (item) => [item.Config.Labels['com.docker.compose.service'], await readStats(item.Id)]),
		),
	);
}

async function measure(profile) {
	const child = spawn(
		'docker',
		[
			'compose',
			'run',
			'--rm',
			'-T',
			'load',
			'node',
			'tools/sync-load/workload.mjs',
			profile,
			mode,
			process.argv[3] ?? '',
		],
		{ stdio: ['ignore', 'pipe', 'inherit'] },
	);
	const exit = new Promise((resolve) => child.on('close', resolve));
	const samples = [];
	let recording = false,
		report;
	async function collect() {
		while (recording) {
			samples.push(await sample());
			await sleep(1000);
		}
	}
	let collection, samplingError;
	try {
		for await (const line of createInterface({ input: child.stdout })) {
			if (line === 'start') {
				console.error('Load started', new Date().toISOString());
				recording = true;
				collection = collect().catch((error) => {
					samplingError = error;
					child.kill();
				});
			} else if (line === 'stop') recording = false;
			else if (line.trim()) report = JSON.parse(line);
		}
	} finally {
		recording = false;
		await collection;
	}
	if (samplingError) throw samplingError;
	if ((await exit) !== 0 || !report) throw Error('Failed profile ' + profile);
	return { ...report, resources: resources(samples) };
}

const reports = [];
const mode = process.argv[2] ?? 'admin';
const byRole = mode !== 'admin' && mode !== 'capacity';
const selected = mode === 'capacity' ? [process.argv[4]] : byRole ? roleProfiles : profiles;
for (const profile of selected) {
	console.error('Running ' + profile);
	const result = await measure(profile);
	if (mode === 'capacity') {
		const after = JSON.parse(execFileSync('docker', ['inspect', ...ids], { encoding: 'utf8' }));
		result.restarts = after.reduce((n, item) => n + item.RestartCount, 0);
		result.stable = stable(result) && result.restarts === 0 && after.every((item) => item.State.Running);
		if (!result.stable) process.exitCode = 1;
	}
	reports.push(result);
	console.error(JSON.stringify(result.sync));
	if (result.errors || result.timeouts || result.sync.outstanding || result.sync.duplicates) process.exitCode = 1;
}
console.log(
	JSON.stringify(
		{ revision, dirty, mode, limits, role: byRole ? { template: lead.key, streams: roleStreams } : undefined, reports },
		null,
		2,
	),
);
