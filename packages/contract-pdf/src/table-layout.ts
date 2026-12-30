export const lineHeight = 13;
const padding = 8;
export function rowHeight(lines: number) {
	return padding + lines * lineHeight;
}

interface Segment {
	row: number;
	start: number;
	count: number;
	nextPage: boolean;
}

/** Plan rows by measured line count. Split only rows that cannot fit on a
 * fresh page. A repeated header always has room for at least one data line. */
export function* paginateRows(
	lines: readonly number[],
	hasHeader: boolean,
	capacity: number,
	space: number,
): Generator<Segment> {
	if (!lines.length) return;
	const first = hasHeader ? 1 : 0;
	const header = hasHeader ? rowHeight(lines[0]) : 0;
	const bodyCapacity = capacity - header;
	if (bodyCapacity < 0 || (lines.length > first && bodyCapacity < rowHeight(1))) {
		throw new Error('error.ws.contract_field_overflow');
	}
	function startHeight(count: number) {
		return rowHeight(count) <= bodyCapacity ? rowHeight(count) : rowHeight(1);
	}
	if (hasHeader) {
		const needed = header + (lines.length > 1 ? startHeight(lines[1]) : 0);
		const nextPage = space < needed;
		yield { row: 0, start: 0, count: lines[0], nextPage };
		space = (nextPage ? capacity : space) - header;
	}
	for (let row = first; row < lines.length; row++) {
		let start = 0;
		while (start < lines[row]) {
			const nextPage = space < (start === 0 ? startHeight(lines[row]) : rowHeight(1));
			if (nextPage) {
				space = bodyCapacity;
				if (hasHeader) yield { row: 0, start: 0, count: lines[0], nextPage: true };
			}
			const count = Math.min(lines[row] - start, Math.floor((space - padding) / lineHeight));
			if (count < 1) throw new Error('error.ws.contract_field_overflow');
			yield { row, start, count, nextPage: nextPage && !hasHeader };
			start += count;
			space -= rowHeight(count);
		}
	}
}
