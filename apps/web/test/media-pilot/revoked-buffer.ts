import assert from 'node:assert/strict';
import { expect, type Page } from '@playwright/test';

/** Compare the server's decision on a warm segment with bytes already delivered to the running player. */
export async function measureRevokedBuffer(page: Page, revoke: () => Promise<void>) {
	const [segment] = await Promise.all([
		page.waitForResponse((r) => new URL(r.url()).pathname.endsWith('.ts') && r.ok()),
		page.getByRole('button', { name: /Weiter mit «Zweite Anleitung/ }).click(),
	]);
	const video = page.locator('video');
	await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.buffered.length)).toBeGreaterThan(0);
	// Keep observing this element even if the portal removes the entire plan on refresh.
	const element = await video.evaluateHandle((v: HTMLVideoElement) => v);
	const bufferedSeconds = await element.evaluate((v) => {
		v.pause();
		v.muted = true;
		const start = v.buffered.start(0);
		v.currentTime = start;
		return v.buffered.end(0) - start;
	});
	assert.ok(bufferedSeconds > 0.5, 'the fixture must have playable bytes on the device');
	const warm = await page.request.get(segment.url());
	assert.equal(warm.status(), 200);
	await warm.dispose();

	await revoke();
	const revokedAt = performance.now();
	const refused = await page.request.get(segment.url());
	assert.equal(refused.status(), 403);
	const segmentDeniedMs = Math.round(performance.now() - revokedAt);
	await refused.dispose();
	const renewal = await page.request.post(new URL('renew', segment.url()).href, {
		headers: { 'X-Clinks-Client': 'web' },
	});
	assert.equal(renewal.status(), 403);
	await renewal.dispose();

	const playback = await element.evaluateHandle(async (v) => {
		const start = v.currentTime;
		const observed = { seconds: 0 };
		const sample = () => {
			observed.seconds = Math.max(observed.seconds, v.currentTime - start);
		};
		v.addEventListener('timeupdate', sample);
		v.addEventListener('emptied', () => v.removeEventListener('timeupdate', sample), { once: true });
		if (v.readyState && v.buffered.length)
			await v.play().catch((error: Error) => {
				if (error.name !== 'AbortError') throw error;
			});
		return observed;
	});
	// The ticket lasts at most two minutes. The portal also refreshes rights every minute.
	await expect
		.poll(() => element.evaluate((v) => v.paused && !v.getAttribute('src') && v.buffered.length === 0), {
			timeout: 125_000,
			intervals: [250, 1000],
		})
		.toBe(true);
	const bufferClearedMs = Math.round(performance.now() - revokedAt);
	const playedAfterDenialSeconds = await playback.evaluate((p) => p.seconds);
	assert.ok(
		playedAfterDenialSeconds <= bufferedSeconds + 0.1,
		'playback after denial must stay within the measured buffer',
	);
	await playback.dispose();
	await element.dispose();
	return { bufferedSeconds, segmentDeniedMs, playedAfterDenialSeconds, bufferClearedMs };
}
