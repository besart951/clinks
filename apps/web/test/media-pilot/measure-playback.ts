import assert from 'node:assert/strict';
import { expect, type Page } from '@playwright/test';

/** One continuous browser sample from opening the ordered plan through pausing its second clip. */
export async function measurePlayback(page: Page, requiresMediaSource: boolean) {
	const cdp = await page.context().newCDPSession(page);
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
	if (requiresMediaSource)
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
	const bufferingMs = await page.evaluate(() =>
		Math.round((window as unknown as { pilotTiming: { stalls: number } }).pilotTiming.stalls),
	);
	await cdp.detach();
	return {
		firstFrameMs: Math.round(started - start),
		nextFrameMs: Math.round(nextFrame - move),
		elapsedMs: Math.round(nextFrame - start),
		bufferingMs,
	};
}
