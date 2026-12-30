import fallback from '../../assets/media-player-demo.webm?url';

const videos = import.meta.glob<string>('../exercises/*.webm', { query: '?url', import: 'default', eager: true });
// Stable fixture identifiers let the separate public demo play the same example without access to the workspace.
export const fixture = (i: number) => '019b0000-0000-7000-8000-0000000000' + String(i).padStart(2, '0');
export function exampleClip(source: string | null) {
	if (!source) return {};
	const i = Number(source.slice(-2));
	return source === fixture(i) && i < 6 ? { example: i } : {};
}
export function exampleVideo(id: string, example?: number) {
	if (example !== undefined) return videos['../exercises/media' + example + '.webm'] ?? fallback;
	const i = Number(id.slice(-2));
	return id === fixture(i) ? (videos['../exercises/media' + (i % 6) + '.webm'] ?? fallback) : fallback;
}
