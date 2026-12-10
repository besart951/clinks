/**
 * How far up from the window's bottom edge the toasts reach: their offset (24px) and three toasts spread out, as they
 * are while the pointer rests on them.
 */
const toastReach = 240;

/**
 * For `{@attach actionBar}` on a bar that sticks to the bottom of the window with the buttons to save or publish.
 * While the toasts (bottom right) could reach the bar, spread out under the pointer included, `--action-bar` on the
 * root holds how far the bar reaches up from the window's bottom edge, so the toasts rise above it instead of covering
 * its buttons.
 */
export function actionBar(bar: HTMLElement) {
	const root = document.documentElement;
	let frame = 0;
	function measure() {
		frame = 0;
		const rect = bar.getBoundingClientRect();
		const height = innerHeight - rect.top;
		const reached = rect.height > 0 && height > 0 && height < toastReach;
		root.style.setProperty('--action-bar', reached ? `${Math.ceil(height) + 8}px` : '0px');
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
