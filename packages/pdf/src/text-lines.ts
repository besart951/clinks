export interface TextMeasure {
	widthOfTextAtSize(text: string, size: number): number;
}

let segmenter: Intl.Segmenter | undefined;
function graphemes(word: string) {
	if (typeof Intl.Segmenter !== 'function') return Array.from(word);
	segmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' });
	return Array.from(segmenter.segment(word), (part) => part.segment);
}

/** Grow a prefix to the column width, then locate the last fitting grapheme.
 * A single oversized glyph still consumes one position, so we always advance. */
function fittingPrefix(chars: string[], start: number, fits: (text: string) => boolean) {
	const limit = chars.length - start;
	const hasRoom = (n: number) => fits(chars.slice(start, start + n).join(''));
	let low = 1,
		high = 2;
	while (high <= limit && hasRoom(high)) {
		low = high;
		high *= 2;
	}
	high = Math.min(high, limit + 1);
	while (high - low > 1) {
		const mid = Math.floor((low + high) / 2);
		if (hasRoom(mid)) low = mid;
		else high = mid;
	}
	return low;
}

export function wrap(text: string, font: TextMeasure, fontSize: number, width: number): string[] {
	const fits = (value: string) => font.widthOfTextAtSize(value, fontSize) <= width;
	const lines: string[] = [];
	for (const paragraph of text.split(/\r\n?|\n/u)) {
		let current = '';
		for (const word of paragraph.split(' ')) {
			const next = current ? `${current} ${word}` : word;
			if (fits(next)) {
				current = next;
				continue;
			}
			if (current) {
				lines.push(current);
				if (fits(word)) {
					current = word;
					continue;
				}
			}
			const chars = graphemes(word);
			for (let start = 0; start < chars.length;) {
				const end = start + fittingPrefix(chars, start, fits);
				current = chars.slice(start, end).join('');
				if (end < chars.length) lines.push(current);
				start = end;
			}
		}
		lines.push(current);
	}
	return lines;
}
