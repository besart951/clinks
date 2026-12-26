import { mediaCover } from '@clinks/contracts/media-editorial';

function encode(image: HTMLVideoElement | ImageBitmap, width: number, height: number) {
	if (!width || !height) throw Error('No frame');
	const canvas = document.createElement('canvas');
	canvas.width = 480;
	canvas.height = 270;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw Error('No canvas');
	const scale = Math.max(canvas.width / width, canvas.height / height);
	ctx.drawImage(
		image,
		(canvas.width - width * scale) / 2,
		(canvas.height - height * scale) / 2,
		width * scale,
		height * scale,
	);
	for (const quality of [0.83, 0.65, 0.45, 0.3]) {
		const result = mediaCover.safeParse(canvas.toDataURL('image/jpeg', quality));
		if (result.success) return result.data;
	}
	throw Error('Image too large');
}
export function videoCover(video: HTMLVideoElement) {
	if (video.readyState < 2) throw Error('No frame');
	return encode(video, video.videoWidth, video.videoHeight);
}
export async function fileCover(file: File) {
	if (file.size > 10_000_000 || !['image/jpeg', 'image/png'].includes(file.type)) throw Error('Invalid image');
	const bitmap = await createImageBitmap(file);
	try {
		return encode(bitmap, bitmap.width, bitmap.height);
	} finally {
		bitmap.close();
	}
}
