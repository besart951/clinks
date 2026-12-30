import { cachedAssets, type FontBytes } from '@clinks/pdf/assets';
import regularUrl from '@clinks/pdf/assets/LiberationSans-Regular.ttf?url';
import boldUrl from '@clinks/pdf/assets/LiberationSans-Bold.ttf?url';
import { bytesOf } from '../data-url.ts';

export const browserFonts = cachedAssets<FontBytes>(async () => {
	const [regular, bold] = await Promise.all([bytesOf(regularUrl), bytesOf(boldUrl)]);
	return { regular, bold };
});
