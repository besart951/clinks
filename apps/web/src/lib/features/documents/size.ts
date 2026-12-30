export function formatBytes(bytes: number, format: (value: number) => string): string {
	if (bytes < 1024) return `${format(bytes)} B`;
	if (bytes < 1024 * 1024) return `${format(Math.round(bytes / 102.4) / 10)} KB`;
	return `${format(Math.round(bytes / 104857.6) / 10)} MB`;
}

/** What a folder or the whole store occupies: kilobytes, megabytes or gigabytes, never bare bytes. */
export function formatStorage(bytes: number, format: (value: number) => string): string {
	if (bytes <= 0) return `${format(0)} KB`;
	const tenths = (value: number) => format(Math.max(1, Math.round(value * 10)) / 10);
	if (bytes < 1024 ** 2) return `${tenths(bytes / 1024)} KB`;
	if (bytes < 1024 ** 3) return `${tenths(bytes / 1024 ** 2)} MB`;
	return `${tenths(bytes / 1024 ** 3)} GB`;
}
