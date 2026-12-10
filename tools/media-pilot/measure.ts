/** Loopback-only experiment with generated fixtures. The test harness issues its own synthetic session. */
import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile, readdir, mkdtemp, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const folder = await mkdtemp(join(tmpdir(), 'clinks-media-pilot-'));
const files = new Map<string, { profile: string; path: string; mime: string }>();
const cache = new Map<string, Buffer>();
const grants = new Map<string, { profiles: string[]; until: number }>();
let hits = 0;
const mime: Record<string, string> = {
	m3u8: 'application/vnd.apple.mpegurl',
	m4s: 'video/iso.segment',
	mp4: 'video/mp4',
	vtt: 'text/vtt',
};
const publicPlayer =
	'<!doctype html><html lang="de"><title>CLinks Medientest</title><video muted playsinline></video></html>';
const server = createServer(async (req, res) => {
	if (req.url === '/') {
		res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' }).end(publicPlayer);
		return;
	}
	const resource = files.get(req.url ?? '');
	if (!resource || !req.url) return res.writeHead(404).end();
	const token = req.headers.cookie?.match(/(?:^|; )pilot=([^;]+)/)?.[1];
	const grant = grants.get(token ?? '');
	if (!grant || grant.until <= Date.now() || !grant.profiles.includes(resource.profile))
		return res.writeHead(403, { 'Cache-Control': 'no-store' }).end();
	try {
		if (!cache.has(req.url)) cache.set(req.url, await readFile(resource.path));
		else hits++;
		res.writeHead(200, { 'Content-Type': resource.mime, 'Cache-Control': 'private, no-store' }).end(cache.get(req.url));
	} catch {
		res.writeHead(500).end();
	}
});
let browser;
try {
	execFileSync('bash', [fileURLToPath(new URL('./fixtures.sh', import.meta.url)), folder]);
	for (const profile of ['physio', 'spitex']) {
		for (const name of await readdir(join(folder, profile))) {
			files.set('/' + profile + '/' + name, {
				profile,
				path: join(folder, profile, name),
				mime: mime[name.split('.').at(-1) ?? ''],
			});
		}
	}
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const address = server.address();
	assert.ok(address && typeof address !== 'string');
	const url = 'http://127.0.0.1:' + address.port;
	function grant(profiles: string[]) {
		const token = randomUUID();
		grants.set(token, { profiles, until: Date.now() + 60_000 });
		return token;
	}
	// Warm the origin cache first, then run the identical requests after expiry and under another scope.
	const first = grant(['physio']);
	const other = grant(['spitex']);
	const request = (path: string, token: string) => fetch(url + path, { headers: { cookie: 'pilot=' + token } });
	for (const path of ['/physio/index.m3u8', '/physio/init.mp4', '/physio/clip-00.m4s', '/physio/captions.vtt']) {
		assert.equal((await request(path, first)).status, 200);
		assert.equal((await request(path, other)).status, 403);
	}
	grants.get(first)!.until = Date.now();
	for (const path of cache.keys()) assert.equal((await request(path, first)).status, 403);
	const renewed = grant(['physio']);
	assert.equal((await request('/physio/clip-00.m4s', renewed)).status, 200);
	assert.equal((await request('/physio/captions.vtt', renewed)).status, 200);

	browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL });
	const samples: {
		run: number;
		warmth: string;
		clips: { firstFrameMs: number; stalledMs: number; playedMs: number }[];
	}[] = [];
	const runs = Number(process.env.PILOT_RUNS ?? 10);
	assert.ok(Number.isInteger(runs) && runs > 0 && runs <= 100);
	for (let run = 0; run < runs; run++) {
		for (const warmth of ['cold', 'warm']) {
			if (warmth === 'cold') cache.clear();
			const context = await browser.newContext();
			await context.addCookies([{ name: 'pilot', value: grant(['physio', 'spitex']), url, httpOnly: true }]);
			const page = await context.newPage();
			const cdp = await context.newCDPSession(page);
			await cdp.send('Network.enable');
			await cdp.send('Network.emulateNetworkConditions', {
				offline: false,
				latency: 40,
				downloadThroughput: 625000,
				uploadThroughput: 125000,
			});
			await page.goto(url);
			const result = await page.evaluate(async () => {
				const video = document.querySelector('video')!;
				async function play(profile: string) {
					const started = performance.now();
					let firstFrame: number | undefined,
						lastStall: number | undefined,
						stalled = 0;
					function waiting() {
						if (firstFrame !== undefined && lastStall === undefined) lastStall = performance.now();
					}
					function playing() {
						if (lastStall !== undefined) {
							stalled += performance.now() - lastStall;
							lastStall = undefined;
						}
					}
					video.addEventListener('waiting', waiting);
					video.addEventListener('playing', playing);
					video.src = '/' + profile + '/index.m3u8';
					const frame = new Promise<void>((resolve) =>
						video.requestVideoFrameCallback(() => {
							firstFrame = performance.now();
							resolve();
						}),
					);
					const ended = new Promise((resolve, reject) => {
						video.onended = resolve;
						video.onerror = () => reject(Error(video.error?.message));
					});
					let timer: ReturnType<typeof setTimeout> | undefined;
					try {
						await Promise.race([
							Promise.all([video.play(), frame, ended]),
							new Promise((_, reject) => {
								timer = setTimeout(() => reject(Error('Playback timed out')), 15000);
							}),
						]);
						return { firstFrameMs: firstFrame! - started, stalledMs: stalled, playedMs: video.duration * 1000 };
					} finally {
						clearTimeout(timer);
						video.removeEventListener('waiting', waiting);
						video.removeEventListener('playing', playing);
					}
				}
				return [await play('physio'), await play('spitex')];
			});
			samples.push({ run, warmth, clips: result });
			await context.close();
		}
	}
	const p95 = (values: number[]) => values.sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1];
	const metrics = ['cold', 'warm'].map((warmth) => {
		const rows = samples.filter((r) => r.warmth === warmth);
		const clips = rows.flatMap((r) => r.clips);
		return {
			warmth,
			samples: rows.length,
			startP95Ms: p95(rows.map((r) => r.clips[0].firstFrameMs)),
			changeP95Ms: p95(rows.map((r) => r.clips[1].firstFrameMs)),
			stallPercent: (100 * clips.reduce((a, c) => a + c.stalledMs, 0)) / clips.reduce((a, c) => a + c.playedMs, 0),
		};
	});
	console.log(
		JSON.stringify(
			{
				browser: browser.version(),
				network: '5 Mbit/s, latency 40 ms (Chromium CDP)',
				syntheticCacheHits: hits,
				metrics,
			},
			null,
			2,
		),
	);
} finally {
	await browser?.close();
	if (server.listening) {
		server.closeAllConnections();
		await new Promise((resolve) => server.close(resolve));
	}
	await rm(folder, { recursive: true, force: true });
}
