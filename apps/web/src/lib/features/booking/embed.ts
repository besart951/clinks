/** Embed documents are real URL paths so the edge can assign their own framing policy. */
export function bookingWidgetUrl(base: string, key: string) {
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
