import { describe, expect, it, vi } from 'vitest';
import { mediaDuration } from '../src/lib/features/media/duration.ts';

const examples = [
	[4, '00:04'],
	[59, '00:59'],
	[60, '01:00'],
	[62, '01:02'],
	[3599, '59:59'],
	[3600, '1:00:00'],
	[3667, '1:01:07'],
	[90_061, '25:01:01'],
] as const;

describe('catalog runtime', () => {
	it.each(examples)('formats %i seconds without rounding up', (seconds, expected) => {
		expect(mediaDuration(seconds, 'de-CH')).toBe(expected);
		expect(mediaDuration(seconds, 'en-US')).toBe(expected);
	});

	it('keeps the same precision in browsers without Intl.DurationFormat', () => {
		vi.stubGlobal('Intl', {});
		try {
			for (const [seconds, expected] of examples) expect(mediaDuration(seconds, 'de-CH')).toBe(expected);
		} finally {
			vi.unstubAllGlobals();
		}
	});
});
