/** Run against the production web build pointed at the local ephemeral API in docs/ops/media-acceptance.md. */
import assert from 'node:assert/strict';
import { mkdtemp, copyFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import { encodeVideo } from '../../../api/src/services/media-encode.ts';
import { loopbackMediaPilot } from '../../../api/test/integration/loopback-media-pilot.ts';
import { syntheticPlan } from './acceptance-data.ts';

const webPort = 5598,
	apiPort = 5599,
	origin = 'http://127.0.0.1:' + webPort,
	apiOrigin = 'http://127.0.0.1:' + apiPort;
const folder = await mkdtemp(join(tmpdir(), 'clinks-media-acceptance-'));
const output = resolve(process.env.MEDIA_PILOT_OUTPUT ?? 'test-results/media-acceptance');
await mkdir(output, { recursive: true });
const samples: {
	scope: string;
	warmth: string;
	firstFrameMs: number;
	nextFrameMs: number;
	bufferingMs: number;
	originReads: number;
	elapsedMs: number;
}[] = [];
const webRoot = fileURLToPath(new URL('../../', import.meta.url));
let browser, web, pilot;
try {
	await copyFile(new URL('../../src/lib/assets/media-player-demo.webm', import.meta.url), join(folder, 'original'));
	await encodeVideo(folder, 'video/webm', process.env.VIDEO_ENCODER === 'libopenh264' ? 'libopenh264' : 'libx264');
	pilot = await loopbackMediaPilot(folder, origin, apiPort);
	web = await preview({
		root: webRoot,
		preview: { host: '127.0.0.1', port: webPort, strictPort: true },
		logLevel: 'error',
	});
	browser = await chromium.launch({ headless: true });
	const { api } = pilot;
	const revocations: (() => Promise<void>)[] = [];
	for (const scope of ['physio', 'spitex'] as const) {
		const fixture = await syntheticPlan(api, scope);
		const ctx = await browser.newContext({
			viewport: scope === 'physio' ? { width: 390, height: 844 } : { width: 1440, height: 900 },
		});
		if (scope === 'spitex')
			await ctx.addInitScript(() => {
				const original = HTMLMediaElement.prototype.canPlayType;
				HTMLMediaElement.prototype.canPlayType = function (type) {
					return /mpegurl/i.test(type) ? '' : original.call(this, type);
				};
			});
		if (fixture.accountCookie) {
			const [name, value] = fixture.accountCookie.split('=');
			await ctx.addCookies([{ name, value, domain: '127.0.0.1', path: '/auth', httpOnly: true, sameSite: 'Strict' }]);
		}
		const page = await ctx.newPage(),
			portal = origin + '/#/media/viewer/' + fixture.tenantId + '/' + scope;
		page.setDefaultTimeout(12000);
		await page.goto(portal + (fixture.invitation ? '?invitation=' + fixture.invitation : ''));
		if (scope === 'physio') {
			await page.getByLabel('E-Mail-Adresse').fill(fixture.email);
			const challenge = page.waitForResponse((r) => r.url().startsWith(apiOrigin) && r.url().endsWith('/viewer/code'));
			await page.getByRole('button', { name: 'Code anfordern' }).click();
			assert.equal((await challenge).status(), 202);
			await page.getByLabel('Bestätigungscode').fill(api.codeIn(fixture.email));
			await page.getByRole('button', { name: 'Code bestätigen' }).click();
		} else await page.getByRole('button', { name: 'Mit angemeldetem CLinks-Konto fortfahren' }).click();
		await expect(page.getByText('Sie sind angemeldet.')).toBeVisible();
		await fixture.assign();
		const guest = api.client();
		const guestResult = await guest.call('POST', '/public/media/' + fixture.tenantId + '/' + scope + '/play', {
			body: { versionId: fixture.clips[1] },
		});
		assert.equal(guestResult.status, scope === 'physio' ? 200 : 403);
		if (scope === 'physio') {
			const cookies = await ctx.cookies(apiOrigin + '/public/media/' + fixture.tenantId + '/' + scope + '/checkout');
			const access = cookies.find((c) => c.name === 'clinks_media_viewer');
			assert.ok(access);
			await fixture.buy(access.name + '=' + access.value);
		}
		for (const warmth of ['cold', 'warm']) {
			const atOrigin = pilot.reads();
			await page.reload();
			await expect(page.getByText('Nur für diese Testperson')).toBeVisible();
			const cdp = await ctx.newCDPSession(page);
			await cdp.send('Network.enable');
			await cdp.send('Network.emulateNetworkConditions', {
				offline: false,
				latency: 40,
				downloadThroughput: 625000,
				uploadThroughput: 125000,
			});
			await page.evaluate(() => {
				const timing = { playing: false, waitingSince: 0, stalls: 0 };
				(window as unknown as { pilotTiming: typeof timing }).pilotTiming = timing;
				document.addEventListener(
					'waiting',
					(e) => {
						if (e.target instanceof HTMLVideoElement && timing.playing && !timing.waitingSince)
							timing.waitingSince = performance.now();
					},
					true,
				);
				document.addEventListener(
					'playing',
					(e) => {
						if (!(e.target instanceof HTMLVideoElement)) return;
						if (timing.waitingSince) timing.stalls += performance.now() - timing.waitingSince;
						timing.waitingSince = 0;
						timing.playing = true;
					},
					true,
				);
			});
			const start = performance.now();
			// The ordered program links intentionally open from its first clip, including on a warm resume.
			await page.getByRole('button', { name: 'Persönliches Programm', exact: true }).click();
			const video = page.locator('video');
			async function firstFrame() {
				await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(1);
				await video.evaluate(
					(v: HTMLVideoElement) =>
						new Promise<void>((resolve, reject) => {
							const deadline = setTimeout(() => reject(Error('No presented frame')), 8000);
							v.muted = true;
							v.requestVideoFrameCallback(() => {
								clearTimeout(deadline);
								resolve();
							});
							void v.play().catch(reject);
						}),
				);
			}
			await firstFrame();
			const started = performance.now();
			if (scope === 'spitex')
				assert.ok(
					await video.evaluate((v: HTMLVideoElement) => v.currentSrc.startsWith('blob:')),
					'MediaSource player must use a blob URL',
				);
			await expect(page.getByRole('heading', { name: 'Start im Sitzen' })).toBeVisible();
			const next = page.getByRole('button', { name: 'Weiter', exact: true });
			const move = performance.now();
			await next.focus();
			await page.keyboard.press('Enter');
			await expect(page.getByRole('heading', { name: /Zweite Anleitung/ })).toBeVisible();
			await firstFrame();
			const nextFrame = performance.now();
			await video.evaluate((v: HTMLVideoElement) => {
				v.currentTime = 1.5;
			});
			await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThanOrEqual(1.5);
			await video.evaluate((v: HTMLVideoElement) => v.pause());
			const session = await ctx.cookies(
				apiOrigin + '/public/media/' + fixture.tenantId + '/' + scope + '/viewer/plans',
			);
			const cookie = session.find((c) => c.name === 'clinks_media_viewer');
			assert.ok(cookie);
			await expect
				.poll(async () => {
					const res = await api.app.request('/public/media/' + fixture.tenantId + '/' + scope + '/viewer/plans', {
						headers: { Cookie: cookie.name + '=' + cookie.value },
					});
					const [p] = (await res.json()) as { position: { index: number; seconds: number } | null }[];
					return p?.position?.index === 1 && p.position.seconds >= 1;
				})
				.toBe(true);
			const bufferingMs = await page.evaluate(() =>
				Math.round((window as unknown as { pilotTiming: { stalls: number } }).pilotTiming.stalls),
			);
			samples.push({
				scope,
				warmth,
				firstFrameMs: Math.round(started - start),
				nextFrameMs: Math.round(nextFrame - move),
				elapsedMs: Math.round(nextFrame - start),
				bufferingMs,
				originReads: pilot.reads() - atOrigin,
			});
			await page.screenshot({ path: join(output, scope + '-' + warmth + '.png') });
			await cdp.detach();
		}
		await page.reload();
		await page.getByRole('button', { name: /Weiter mit «Zweite Anleitung/ }).click();
		await expect(page.getByRole('heading', { name: /Zweite Anleitung/ })).toBeVisible();
		await expect
			.poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime))
			.toBeGreaterThan(0.9);
		if (scope === 'physio') {
			await page.setViewportSize({ width: 844, height: 390 });
			assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
			await page.screenshot({ path: join(output, 'physio-landscape.png') });
		}
		await ctx.setOffline(true);
		await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
		await ctx.setOffline(false);
		await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true);
		await page.reload();
		await expect(page.getByRole('button', { name: /Weiter mit «Zweite Anleitung/ })).toBeVisible();
		revocations.push(async () => {
			await fixture.revoke();
			await page.reload();
			await expect(page.getByText('Aktuell sind keine Inhalte für Sie freigegeben.')).toBeVisible();
			await page.getByRole('button', { name: 'Abmelden' }).click();
			await page.reload();
			await expect(page.getByText('Nur für diese Testperson')).toHaveCount(0);
			await expect(page.getByText('Sie sind angemeldet.')).toHaveCount(0);
			await ctx.close();
		});
	}
	assert.equal((await api.client().call('GET', '/public/booking/synthetic-praxis')).status, 200);
	const fingerprints = await pilot.restore();
	assert.ok(fingerprints.some((row) => row.startsWith('booking_type|4|')));
	assert.ok(fingerprints.some((row) => row.startsWith('notice|')));
	assert.ok(fingerprints.some((row) => row.startsWith('settlement|1|')));
	for (const probe of revocations) await probe();
	const result = { browser: browser.version(), network: '5 Mbit/s, 40 ms', fingerprints, samples };
	await writeFile(join(output, 'results.json'), JSON.stringify(result, null, 2) + '\n');
	console.log(JSON.stringify(result));
} finally {
	await browser?.close();
	await web?.close();
	await pilot?.stop();
	await rm(folder, { recursive: true, force: true });
}
