import { describe, expect, it } from 'vitest';
import { partCount, partBytes, mediaPart, completeMediaParts } from '../src/media/media-parts.ts';

describe('media part boundaries', () => {
	it('uses exclusive slice ends for exact byte boundaries and the last byte', () => {
		expect(mediaPart(partBytes, 1)).toEqual({ start: 0, end: partBytes, bytes: partBytes });
		expect(partCount(partBytes * 128)).toBe(128);
		expect(mediaPart(partBytes + 1, 2)).toEqual({ start: partBytes, end: partBytes + 1, bytes: 1 });
		expect(mediaPart(partBytes, 2)).toBeNull();
	});
	it('does not create empty or fractional parts', () => {
		for (const n of [0, -1, 1.2, NaN, Infinity]) expect(mediaPart(5, n)).toBeNull();
		for (const size of [0, -1, 1.2, NaN, Infinity]) expect(mediaPart(size, 1)).toBeNull();
		expect(completeMediaParts(0, {}, [])).toBeFalsy();
	});
	it('requires the exact sequence of acknowledged bytes before publication', () => {
		const first = { n: 1, bytes: partBytes, checksum: 'first' };
		const last = { n: 2, bytes: 1, checksum: 'last' };
		const complete = (parts: (typeof first)[]) => completeMediaParts(partBytes + 1, { 1: 'first', 2: 'last' }, parts);
		expect(complete([first, last])).toBeTruthy();
		for (const parts of [
			[first],
			[last, first],
			[first, first],
			[first, { ...last, bytes: 2 }],
			[first, { ...last, checksum: 'other' }],
		])
			expect(complete(parts)).toBeFalsy();
	});
});
