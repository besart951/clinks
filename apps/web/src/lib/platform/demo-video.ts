/** WebKitGTK cannot stream the desktop bundle's tauri: scheme directly. */
export async function bindDemoVideo(video: Pick<HTMLVideoElement, 'src'>, url: string, signal: AbortSignal) {
	signal.throwIfAborted();
	if (location.protocol !== 'tauri:') {
		video.src = url;
		return;
	}

	const asset = new URL(url, location.href);
	if (asset.protocol !== location.protocol || asset.host !== location.host) throw Error('Unexpected demo asset');
	const response = await fetch(asset, { signal, credentials: 'omit', redirect: 'error' });
	if (!response.ok) throw Error('Missing demo asset');
	const clip = await response.blob();
	signal.throwIfAborted();
	const local = URL.createObjectURL(clip);
	signal.addEventListener('abort', () => URL.revokeObjectURL(local), { once: true });
	video.src = local;
}
