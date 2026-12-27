/**
 * How far up from the window's bottom edge the toasts reach: their offset (24px) and three toasts spread out, as they
 * are while the pointer rests on them.
 */
const toastReach = 240;
const bars = new Set<HTMLElement>();
let observer: ResizeObserver | undefined;
let frame = 0;

function setOffset(property: '--mobile-nav-height' | '--action-bar', pixels: number) {
	const style = document.documentElement.style;
	const value = pixels > 0 ? pixels + 'px' : '';
	if (style.getPropertyValue(property) !== value) style.setProperty(property, value);
}

function measure() {
	// Padding for the home indicator can change without a viewport resize. First move the sticky editors,
	// then measure their new positions for the toasts. The editors themselves may be exactly as tall as before.
	const nav = [...bars].find((bar) => bar.hasAttribute('data-mobile-nav'));
	setOffset('--mobile-nav-height', nav ? Math.ceil(nav.getBoundingClientRect().height) : 0);
	let offset = 0;
	for (const bar of bars) {
		const rect = bar.getBoundingClientRect();
		const height = innerHeight - rect.top;
		if (rect.height > 0 && height > 0 && height < toastReach) {
			offset = Math.max(offset, Math.ceil(height) + 8);
		}
	}
	setOffset('--action-bar', offset);
}

function schedule() {
	frame ||= requestAnimationFrame(() => {
		frame = 0;
		measure();
	});
}

/** Keep toasts above all visible sticky action bars and the phone navigation. */
export function actionBar(bar: HTMLElement) {
	if (!observer) {
		observer = new ResizeObserver(schedule);
		addEventListener('scroll', schedule, { capture: true, passive: true });
		addEventListener('resize', schedule, { passive: true });
	}
	bars.add(bar);
	observer.observe(bar, { box: 'border-box' });
	measure();
	return () => {
		observer?.unobserve(bar);
		bars.delete(bar);
		if (!bars.size) {
			observer?.disconnect();
			observer = undefined;
			cancelAnimationFrame(frame);
			frame = 0;
			removeEventListener('scroll', schedule, { capture: true });
			removeEventListener('resize', schedule);
		}
		measure();
	};
}
