/** How far up from the window's bottom edge the toasts stack: their offset (24px) and one toast, with some slack. */
const toastBand = 120;

/**
 * For `{@attach actionBar}` on a bar that sticks to the bottom of the window with the buttons to save or publish.
 * While the bar reaches into the strip where the toasts (bottom right) appear, `--action-bar` on the root holds how far
 * it reaches up from the window's bottom edge, so the toasts rise above it instead of covering its buttons.
 */
export function actionBar(bar: HTMLElement) {
	const root = document.documentElement;
	let frame = 0;
	function measure() {
		frame = 0;
		const rect = bar.getBoundingClientRect();
		const inBand = rect.height > 0 && rect.top < innerHeight && innerHeight - rect.bottom < toastBand;
		root.style.setProperty('--action-bar', inBand ? `${Math.ceil(innerHeight - rect.top) + 8}px` : '0px');
	}
	function schedule() {
		frame ||= requestAnimationFrame(measure);
	}
	measure();
	const observer = new ResizeObserver(schedule);
	observer.observe(bar);
	addEventListener('scroll', schedule, { capture: true, passive: true });
	addEventListener('resize', schedule, { passive: true });
	return () => {
		cancelAnimationFrame(frame);
		observer.disconnect();
		removeEventListener('scroll', schedule, { capture: true });
		removeEventListener('resize', schedule);
		root.style.removeProperty('--action-bar');
	};
}
