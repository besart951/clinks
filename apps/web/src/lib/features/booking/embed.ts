import type { BookingSettingsView } from '@clinks/contracts/booking-admin';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';

/** Only preview text may refer to the unsaved short name. */
export function bookingLinks(base: string, settings: Pick<BookingSettingsView, 'slug' | 'publicToken'>) {
	const preview = (key: string) => webLink(base, publicRoutes.booking(key));
	const key = settings.slug || settings.publicToken;
	return {
		live: preview(key),
		fallback: preview(settings.publicToken),
		prefix: preview('').replace(/^https?:\/\//, ''),
		widget: bookingWidgetUrl(base, key),
		preview,
	};
}
export type PublicBookingLinks = ReturnType<typeof bookingLinks>;

/** Embed documents are real URL paths so the edge can assign their own framing policy. */
function bookingWidgetUrl(base: string, key: string) {
	return new URL('/embed/book#' + encodeURIComponent(key), base);
}
function attr(text: string) {
	return text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}
export function widgetSnippet(url: URL, title: string) {
	const frame =
		'<iframe src="' +
		attr(url.href) +
		'" title="' +
		attr(title) +
		'" width="100%" height="700" loading="lazy" style="border:0;display:block"></iframe>';
	return [
		frame,
		'<script>',
		'(() => {',
		'  const frame = document.currentScript.previousElementSibling;',
		"  window.addEventListener('message', (e) => {",
		"    if (e.source !== frame.contentWindow || e.origin !== new URL(frame.src).origin || e.data?.type !== 'clinks:booking:resize') return;",
		'    if (Number.isSafeInteger(e.data.height) && e.data.height > 0) frame.height = String(e.data.height);',
		'  });',
		'})();',
		'</script>',
	].join('\n');
}
