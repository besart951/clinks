import { bindDemoVideo } from './demo-video.ts';

export interface VideoSource {
	url: string;
	demo: boolean;
	authorize?: () => Promise<string | null>;
}

/** Bind one authorized source and remove buffered bytes and old listeners on release. */
export async function attachVideo(
	video: HTMLVideoElement,
	session: VideoSource,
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
	if (session.demo) return bindDemoVideo(video, session.url, signal);
	if (!session.authorize && video.canPlayType('application/vnd.apple.mpegurl')) {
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
		async xhrSetup(xhr, url) {
			if (session.authorize) {
				const base = new URL(session.url, document.baseURI);
				const resource = new URL(url, base);
				if (new URL('.', resource).href !== new URL('.', base).href) throw Error('Unexpected preview URL');
				const token = await session.authorize();
				signal.throwIfAborted();
				if (!token) throw Error('Unauthorized');
				xhr.open('GET', resource.href, true);
				xhr.setRequestHeader('Authorization', 'Bearer ' + token);
				return;
			}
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
