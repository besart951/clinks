import { afterEach, expect, it, vi } from 'vitest';
import { bindDemoVideo } from '../src/lib/platform/demo-video.ts';

const clip = '/_app/immutable/assets/media0.webm';
function setup(page = 'tauri://localhost/index.html') {
	const video = { src: '' };
	const controller = new AbortController();
	const read = vi.fn<typeof fetch>();
	const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview');
	const release = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
	vi.stubGlobal('location', new URL(page));
	vi.stubGlobal('fetch', read);
	return { video, controller, read, create, release };
}

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

it('gives WebKit a local video it can play and releases it on selection change', async () => {
	const { video, controller, read, create, release } = setup();
	read.mockResolvedValue(new Response('clip', { headers: { 'Content-Type': 'video/webm' } }));
	await bindDemoVideo(video, clip, controller.signal);
	expect(String(read.mock.calls[0]?.[0])).toBe('tauri://localhost' + clip);
	expect(read.mock.calls[0]?.[1]).toMatchObject({ signal: controller.signal, credentials: 'omit' });
	expect(create).toHaveBeenCalledOnce();
	expect(video.src).toBe('blob:preview');
	expect(release).not.toHaveBeenCalled();
	controller.abort();
	expect(release).toHaveBeenCalledWith('blob:preview');
});

it('never attaches a late desktop response over the next selection', async () => {
	const { video, controller, read, create } = setup();
	const result = Promise.withResolvers<Response>();
	read.mockReturnValue(result.promise);
	const loading = bindDemoVideo(video, clip, controller.signal);
	controller.abort();
	video.src = 'next';
	result.resolve(new Response('late'));
	await expect(loading).rejects.toMatchObject({ name: 'AbortError' });
	expect(create).not.toHaveBeenCalled();
	expect(video.src).toBe('next');
});

it('keeps the desktop loader local and leaves failed requests retryable', async () => {
	const { video, controller, read, create } = setup();
	for (const url of ['tauri://unrelated/other.webm', 'https://example.org/video.webm']) {
		await expect(bindDemoVideo(video, url, controller.signal)).rejects.toThrow();
	}
	expect(read).not.toHaveBeenCalled();
	read.mockResolvedValue(new Response(null, { status: 404 }));
	await expect(bindDemoVideo(video, clip, controller.signal)).rejects.toThrow();
	expect(create).not.toHaveBeenCalled();
	expect(video.src).toBe('');
});

it.each([
	['https://example.org/', clip],
	['file:///demo/index.html', 'data:video/webm;base64,AA=='],
])('lets the browser load the original demo on %s', async (page, url) => {
	const { video, controller, read, create } = setup(page);
	await bindDemoVideo(video, url, controller.signal);
	expect(video.src).toBe(url);
	expect(read).not.toHaveBeenCalled();
	expect(create).not.toHaveBeenCalled();
});
