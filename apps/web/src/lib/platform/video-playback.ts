import type { MediaSession } from '../data/media-playback.ts';

/** Bind one authorized source and remove buffered bytes and old listeners on release. */
export async function attachVideo(
	video: HTMLVideoElement,
	session: MediaSession,
	signal: AbortSignal,
	fail: () => void,
) {
	let dispose = () => {};
	const clear = () => {
		dispose();
		video.pause();
		video.removeAttribute('src');
		video.load();
	};
	signal.throwIfAborted();
	signal.addEventListener('abort', clear, { once: true });
	if (session.demo || video.canPlayType('application/vnd.apple.mpegurl')) {
		video.src = session.url;
		return;
	}
	const { default: Hls } = await import('hls.js/light');
	signal.throwIfAborted();
	if (!Hls.isSupported()) throw Error('unsupported');
	const hls = new Hls({
		maxBufferLength: 12,
		backBufferLength: 0,
		maxMaxBufferLength: 16,
		xhrSetup(xhr) {
			xhr.withCredentials = true;
		},
	});
	dispose = () => hls.destroy();
	hls.on(Hls.Events.ERROR, (_event, data) => {
		if (data.fatal) fail();
	});
	hls.loadSource(session.url);
	hls.attachMedia(video);
}
export function saveMediaData() {
	return (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
}
