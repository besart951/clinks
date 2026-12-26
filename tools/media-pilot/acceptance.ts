/** Run against the production web build pointed at the local ephemeral API in docs/ops/media-acceptance.md. */
import assert from 'node:assert/strict';
import { mkdtemp, copyFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import { encodeVideo } from '../../apps/api/src/services/media/encode.ts';
import { loopbackMediaPilot } from '../../apps/api/test/integration/loopback-media-pilot.ts';
import { expectInsideProgramCard } from '../../apps/web/test/e2e/portal-layout.ts';
import { measureRevokedBuffer } from './revoked-buffer.ts';
import { measurePlayback } from './measure-playback.ts';
import { checkSharedDevice, enterCode } from './shared-device.ts';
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
/** The web app whose production build (`pnpm --filter @clinks/web build`) the run serves. */
const webRoot = fileURLToPath(new URL('../../apps/web/', import.meta.url));
let browser, web, pilot;
try {
	await copyFile(new URL('src/lib/assets/media-player-demo.webm', `file://${webRoot}`), join(folder, 'original'));
	await encodeVideo(folder, 'video/webm', process.env.VIDEO_ENCODER === 'libopenh264' ? 'libopenh264' : 'libx264');
	pilot = await loopbackMediaPilot(folder, origin, apiPort);
	web = await preview({
		root: webRoot,
		preview: { host: '127.0.0.1', port: webPort, strictPort: true },
		logLevel: 'error',
	});
	browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL });
	const { api } = pilot;
	const revocations: (() => Promise<void>)[] = [];
	let revokedBuffer: Awaited<ReturnType<typeof measureRevokedBuffer>> | undefined;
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
		if (scope === 'physio') await enterCode(page, fixture.email, api.codeIn);
		else await page.getByRole('button', { name: 'Mit angemeldetem CLinks-Konto fortfahren' }).click();
		await expect(page.getByText('Sie sind angemeldet.')).toBeVisible();
		const receipts = page.getByRole('link', { name: 'Meine Videozugänge und Belege' });
		if (scope === 'physio') await expect(receipts).toBeVisible();
		else await expect(receipts).toHaveCount(0);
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
			const orders = await ctx.newPage();
			await orders.goto(origin + '/#/media-account/' + fixture.tenantId + '/physio/orders');
			await expect(orders.getByRole('heading', { name: 'Tagespass' })).toBeVisible();
			await expect(orders.getByText('Beispielpraxis CH', { exact: false })).toBeVisible();
			await orders.close();
		}
		for (const warmth of ['cold', 'warm']) {
			const atOrigin = pilot.reads();
			await page.reload();
			if (warmth === 'warm' && scope === 'spitex') {
				const plans = apiOrigin + '/public/media/' + fixture.tenantId + '/' + scope + '/viewer/plans/';
				const restart = await ctx.request.put(plans + fixture.planId + '/position', {
					headers: { 'X-Clinks-Client': 'web' },
					data: { index: 0, seconds: 0 },
				});
				assert.equal(restart.status(), 204);
				await page.reload();
			}
			await expect(page.getByText('Nur für diese Testperson')).toBeVisible();
			const timing = await measurePlayback(page, scope === 'spitex');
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
			samples.push({ scope, warmth, ...timing, originReads: pilot.reads() - atOrigin });
			await expectInsideProgramCard(page);
			await page.screenshot({ path: join(output, scope + '-' + warmth + '.png') });
		}
		await page.reload();
		const resume = page.getByRole('button', { name: /Weiter mit «Zweite Anleitung/ });
		await expect(resume).toBeVisible();
		if (scope === 'physio') {
			for (const width of [320, 390]) {
				await page.setViewportSize({ width, height: 844 });
				await expectInsideProgramCard(page, resume);
				await page.screenshot({ path: join(output, 'physio-resume-' + width + '.png') });
			}
		}
		await resume.click();
		await expect(page.getByRole('heading', { name: /Zweite Anleitung/ })).toBeVisible();
		await expect
			.poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime))
			.toBeGreaterThan(0.9);
		if (scope === 'physio') {
			await page.setViewportSize({ width: 320, height: 700 });
			await expectInsideProgramCard(page);
			await page.screenshot({ path: join(output, 'physio-320.png') });
			await page.setViewportSize({ width: 844, height: 390 });
			await expectInsideProgramCard(page);
			assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
			await page.screenshot({ path: join(output, 'physio-landscape.png') });
		}
		await ctx.setOffline(true);
		await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
		await ctx.setOffline(false);
		await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true);
		await page.reload();
		await expect(page.getByRole('button', { name: /Weiter mit «Zweite Anleitung/ })).toBeVisible();
		if (scope === 'physio') {
			await checkSharedDevice(browser, portal, fixture.email, api.codeIn);
			await page.reload();
			await expect(page.getByText('Nur für diese Testperson')).toBeVisible();
		}
		revocations.push(async () => {
			if (scope === 'spitex') revokedBuffer = await measureRevokedBuffer(page, fixture.revoke);
			else await fixture.revoke();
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
	const guest = await browser.newPage({ viewport: { width: 390, height: 844 } });
	await guest.goto(origin + '/#/book/synthetic-praxis');
	await guest.getByRole('link', { name: 'Videothek' }).click();
	const clipCard = guest.getByRole('link', { name: /Zweite Anleitung/ });
	await expect(clipCard.locator('time')).toContainText('00:04');
	await clipCard.click();
	const runtime = guest.locator('article time');
	await expect(runtime).toContainText('00:04');
	await expect(runtime).toHaveAttribute('datetime', 'PT4S');
	await guest.getByRole('button', { name: 'Wiedergabe starten' }).click();
	await expect.poll(() => guest.locator('video').evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(1);
	expect(await guest.locator('video').evaluate((v: HTMLVideoElement) => v.duration)).toBeCloseTo(4, 1);
	await expect(runtime).toBeVisible();
	await guest.screenshot({ path: join(output, 'physio-guest.png') });
	await guest.close();
	const fingerprints = await pilot.restore();
	assert.ok(fingerprints.some((row) => row.startsWith('booking_type|4|')));
	assert.ok(fingerprints.some((row) => row.startsWith('notice|')));
	assert.ok(fingerprints.some((row) => row.startsWith('settlement|1|')));
	for (const probe of revocations) await probe();
	assert.ok(revokedBuffer);
	const result = { browser: browser.version(), network: '5 Mbit/s, 40 ms', fingerprints, samples, revokedBuffer };
	await writeFile(join(output, 'results.json'), JSON.stringify(result, null, 2) + '\n');
	console.log(JSON.stringify(result));
} finally {
	await browser?.close();
	await web?.close();
	await pilot?.stop();
	await rm(folder, { recursive: true, force: true });
}
