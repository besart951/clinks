export interface FontPair<Font> {
	regular: Font;
	bold: Font;
}

export type FontBytes = FontPair<Uint8Array>;

/** Only concurrent requests and successful loads are shared. A failed download can be retried offline or online. */
export function cachedAssets<T>(load: () => Promise<T>) {
	let pending: Promise<T> | undefined;
	return () =>
		(pending ??= load().catch((error) => {
			pending = undefined;
			throw error;
		}));
}
