// The light distribution exposes the core player API and omits alternate audio and embedded subtitles.
// CLinks generates MPEG-TS variants and serves standalone, permission-checked WebVTT tracks.
declare module 'hls.js/light' {
	export { default } from 'hls.js';
}
