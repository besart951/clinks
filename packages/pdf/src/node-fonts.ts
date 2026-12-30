import { readFile } from 'node:fs/promises';
import { cachedAssets, type FontBytes } from './assets.ts';

export const nodeFonts = cachedAssets<FontBytes>(async () => {
	const [regular, bold] = await Promise.all([
		readFile(new URL('../assets/LiberationSans-Regular.ttf', import.meta.url)),
		readFile(new URL('../assets/LiberationSans-Bold.ttf', import.meta.url)),
	]);
	return { regular: new Uint8Array(regular), bold: new Uint8Array(bold) };
});
