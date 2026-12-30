import { expect, it, vi } from 'vitest';
import { cachedAssets } from '../src/assets.ts';
import { nodeFonts } from '../src/node-fonts.ts';

it('shares in-flight and successful loads, but retries a failed read', async () => {
	const first = Promise.withResolvers<Uint8Array>();
	const bytes: Uint8Array = new Uint8Array([7]);
	const load = vi.fn(async () => bytes).mockReturnValueOnce(first.promise);
	const read = cachedAssets(load);
	const interrupted = read();
	expect(read()).toBe(interrupted);
	first.reject(new Error('unavailable'));
	await expect(interrupted).rejects.toThrow('unavailable');
	const ready = read();
	await expect(ready).resolves.toBe(bytes);
	expect(read()).toBe(ready);
	expect(load).toHaveBeenCalledTimes(2);
});

it('provides just the two base fonts for a report', async () => {
	const fonts = await nodeFonts();
	expect(Object.keys(fonts).sort()).toEqual(['bold', 'regular']);
	expect(fonts.bold).toBeInstanceOf(Uint8Array);
	expect(fonts.regular.byteLength).toBeGreaterThan(0);
	expect(await nodeFonts()).toBe(fonts);
});
