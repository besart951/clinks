import { expect, it } from 'vitest';
import { wrap } from '../src/text-lines.ts';

it('bounds the cost of measuring a long cell without spaces', () => {
	let measured = 0;
	const font = {
		widthOfTextAtSize(text: string) {
			measured += text.length;
			return text.length;
		},
	};
	const word = '0123456789'.repeat(80);
	const lines = wrap(word, font, 1, 16);
	expect(lines.join('')).toBe(word);
	expect(lines).toHaveLength(50);
	expect(measured).toBeLessThan(40 * word.length);
});

it('keeps surrogate pairs and combining marks intact while wrapping', () => {
	const font = { widthOfTextAtSize: (text: string) => Array.from(text.normalize('NFC')).length };
	expect(wrap('a🌱e\u0301z', font, 1, 1)).toEqual(['a', '🌱', 'e\u0301', 'z']);
});

it('preserves hard line breaks including blank lines in imported notes', () => {
	const font = { widthOfTextAtSize: (text: string) => text.length };
	expect(wrap('a b\r\n\r\ne', font, 1, 3)).toEqual(['a b', '', 'e']);
});
