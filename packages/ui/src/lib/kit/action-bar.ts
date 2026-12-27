/**
 * How far up from the window's bottom edge the toasts reach: their offset (24px) and three toasts spread out, as they
 * are while the pointer rests on them.
 */
const toastReach = 240;
const offsets = new Map<HTMLElement, number>();

// A sticky editor and the fixed phone navigation can be visible together. Both offsets are measured from the bottom.
function publishOffset() {
	const root = document.documentElement;
	if (offsets.size) root.style.setProperty('--action-bar', Math.max(...offsets.values()) + 'px');
	else root.style.removeProperty('--action-bar');
}

/**
 * For `{@attach actionBar}` on the phone navigation or a bar that sticks to the bottom of the window.
 * While the toasts (bottom right) could reach the bar, spread out under the pointer included, `--action-bar` on the
 * root holds how far the bar reaches up from the window's bottom edge, so the toasts rise above it instead of covering
 * its buttons.
 */
export function actionBar(bar: HTMLElement) {
	let frame = 0;
	// Long translated labels and larger type can make the phone navigation taller than its minimum.
	const nav = bar.hasAttribute('data-mobile-nav');
	function navHeight(height: number) {
		const root = document.documentElement.style;
		if (height > 0) root.setProperty('--mobile-nav-height', height + 'px');
		else root.removeProperty('--mobile-nav-height');
	}
	function measure() {
		frame = 0;
		const rect = bar.getBoundingClientRect();
		const height = innerHeight - rect.top;
		if (nav) navHeight(Math.ceil(rect.height));
		const reached = rect.height > 0 && height > 0 && height < toastReach;
		const offset = reached ? Math.ceil(height) + 8 : 0;
		if (offsets.get(bar) === offset) return;
		offsets.set(bar, offset);
		publishOffset();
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
		if (nav) navHeight(0);
		offsets.delete(bar);
		publishOffset();
	};
}
