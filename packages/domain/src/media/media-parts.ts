/** Both original-file stores and the web client use the same one-based part numbers. */
export const partBytes = 8 * 1024 * 1024;

export function partCount(size: number) {
	return Number.isSafeInteger(size) && size > 0 ? Math.ceil(size / partBytes) : 0;
}

export function mediaPart(size: number, n: number) {
	if (!Number.isSafeInteger(n) || n < 1 || n > partCount(size)) return null;
	const start = (n - 1) * partBytes;
	const end = Math.min(size, start + partBytes);
	return { start, end, bytes: end - start };
}

interface ReceivedPart {
	n: number;
	bytes: number;
	checksum: string;
}

/** An original is complete only when every reserved part is present, in order. */
export function completeMediaParts(
	size: number,
	checksums: Readonly<Record<string, string>>,
	parts: readonly ReceivedPart[],
) {
	return (
		parts.length > 0 &&
		parts.length === partCount(size) &&
		parts.every(
			(part, index) =>
				part.n === index + 1 &&
				part.bytes === mediaPart(size, part.n)?.bytes &&
				!!part.checksum &&
				part.checksum === checksums[part.n],
		)
	);
}
