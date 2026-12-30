import type { QrImages } from './types.ts';

async function svg(value: string, margin: number) {
	const { default: encoder } = await import('qrcode');
	return encoder.toString(value, { type: 'svg', errorCorrectionLevel: 'M', margin });
}

/** Render locally. The input can contain a personal access link. */
export const browserQrImages: QrImages = {
	async preview(value, margin) {
		return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(await svg(value, margin));
	},
	async png(value, width) {
		const { default: encoder } = await import('qrcode');
		return encoder.toDataURL(value, { width, margin: 4 });
	},
	async file(value, format) {
		if (format === 'svg') return new Blob([await svg(value, 4)], { type: 'image/svg+xml' });
		const { default: encoder } = await import('qrcode');
		const canvas = await encoder.toCanvas(value, { margin: 4, width: 600 });
		return new Promise<Blob>((resolve, reject) =>
			canvas.toBlob((file) => (file ? resolve(file) : reject(new Error('PNG'))), 'image/png'),
		);
	},
};
