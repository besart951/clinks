import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

const exec = promisify(execFile);
async function probes(t) {
	const dir = await mkdtemp(join(tmpdir(), 'clinks-monitor-'));
	t.after(() => rm(dir, { recursive: true, force: true }));
	const server = createServer((req, res) => {
		const status = Number(req.url.slice(1, 4));
		res.writeHead(status, { Location: '/204' }).end();
	});
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	t.after(() => server.close());
	const url = (status) => 'http://127.0.0.1:' + server.address().port + '/' + status + '?test=private';
	const stamp = join(dir, 'backup marker');
	await writeFile(stamp, '');
	// Test health endpoints with real curl, without connecting to an operator's database or Docker daemon.
	await writeFile(join(dir, 'psql'), '#!/bin/sh\ncat >/dev/null\nexit "${SQL_EXIT:-0}"\n', { mode: 0o700 });
	await writeFile(join(dir, 'docker'), '#!/bin/sh\necho "$TEST_LOG"\n', { mode: 0o700 });
	const run = (changes) =>
		exec('bash', [join(import.meta.dirname, 'monitor.sh')], {
			timeout: 15_000,
			env: {
				PATH: dir + ':' + process.env.PATH,
				PGDATABASE: 'test',
				API_HEALTH_URL: url(200),
				SYNC_HEALTH_URL: url(204),
				BACKUP_STAMP: stamp,
				...changes,
			},
		});
	const age = (hours) => {
		const at = new Date(Date.now() - hours * 3600_000);
		return utimes(stamp, at, at);
	};
	return { run, age, url, stamp };
}

test('rejects redirects and outages, names the service without its URL and recovers', async (t) => {
	const { run, url } = await probes(t);
	await run();
	for (const [key, label] of [
		['API_HEALTH_URL', 'API'],
		['SYNC_HEALTH_URL', 'PowerSync'],
	]) {
		for (const status of [302, 503]) {
			await assert.rejects(run({ [key]: url(status) }), (error) => {
				assert.equal(error.code, 1);
				assert.match(error.stderr, new RegExp(label));
				assert.doesNotMatch(error.stdout + error.stderr, /private/);
				return true;
			});
		}
	}
	await run();
});

test('requires a real, recent backup marker with a plausible timestamp', async (t) => {
	const { run, age, stamp } = await probes(t);
	await assert.rejects(run({ BACKUP_STAMP: stamp + '.missing' }), /backup/i);
	for (const hours of [27, 26, -1]) {
		await age(hours);
		await assert.rejects(run(), /backup/i);
	}
	await age(25);
	await run();
});

test('propagates failed SQL checks and alerts on recent webhook failures', async (t) => {
	const { run } = await probes(t);
	await assert.rejects(run({ SQL_EXIT: '3' }), { code: 3 });
	const COMPOSE_FILE = 'synthetic.yml';
	await assert.rejects(run({ COMPOSE_FILE, TEST_LOG: '{"event":"billing.webhook_failed"}' }), /Stripe/);
	await run({ COMPOSE_FILE, TEST_LOG: '{"event":"ok"}' });
});
