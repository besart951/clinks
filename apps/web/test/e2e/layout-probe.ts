import type { Page } from '@playwright/test';

/**
 * Content the reader cannot reach: the page scrolls sideways, or an element reaches past the viewport or is cut by
 * an ancestor that hides overflow. An element inside a region that scrolls on its own (a wide board or table) is
 * reachable and is left out. Only the outermost element of a cut-off part is named.
 */
export async function layoutProblems(page: Page): Promise<string[]> {
	// A page that reloads while it is measured is measured again on the next poll.
	return page.evaluate(measure).catch((error: Error) => [`not measured yet: ${error.message.split('\n')[0]}`]);
}

function measure(): string[] {
	const viewport = document.documentElement.clientWidth;
	const problems: string[] = [];
	if (document.documentElement.scrollWidth > viewport + 1)
		problems.push(`page is ${document.documentElement.scrollWidth}px wide in a ${viewport}px viewport`);

	const scrolls = (element: Element) => {
		const style = getComputedStyle(element);
		return /(auto|scroll)/.test(style.overflowX) && element.scrollWidth > element.clientWidth + 1;
	};
	const clips = (element: Element) => {
		const style = getComputedStyle(element);
		return /(hidden|clip)/.test(style.overflowX);
	};
	const name = (element: Element) => {
		const label =
			element.getAttribute('aria-label') ||
			element.getAttribute('data-slot') ||
			(element.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
		const classes = typeof element.className === 'string' ? element.className.split(' ').slice(0, 3).join('.') : '';
		return `<${element.tagName.toLowerCase()}${classes ? '.' + classes : ''}> «${label}»`;
	};
	/** Why this element cannot be seen in full, or null. */
	const cut = (element: Element): string | null => {
		const box = element.getBoundingClientRect();
		if (box.width < 2 || box.height < 2) return null;
		const style = getComputedStyle(element);
		if (style.visibility === 'hidden' || style.position === 'fixed' || element.closest('.sr-only')) return null;
		// Moved on purpose (a progress bar's fill, a sliding panel) rather than laid out too wide.
		if (style.transform !== 'none') return null;
		for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
			if (scrolls(parent)) return null;
			// Text cut with an ellipsis is a deliberate, visible shortening.
			if (clips(parent) && getComputedStyle(parent).textOverflow === 'ellipsis') return null;
			if (clips(parent)) {
				const frame = parent.getBoundingClientRect();
				if (box.right > frame.right + 1 || box.left < frame.left - 1)
					return `${Math.round(box.right - frame.right)}px cut off by ${name(parent)}`;
			}
		}
		if (box.right > viewport + 1) return `${Math.round(box.right - viewport)}px past the viewport`;
		if (box.left < -1) return `${Math.round(-box.left)}px left of the viewport`;
		return null;
	};
	const roots = [...document.querySelectorAll('main, [role="dialog"]')];
	for (const root of roots)
		for (const element of root.querySelectorAll('*')) {
			const reason = cut(element);
			if (!reason) continue;
			// Report the outermost cut element only; its children are cut with it.
			const parent = element.parentElement;
			if (parent && root.contains(parent) && parent !== root && cut(parent)) continue;
			problems.push(`${name(element)}: ${reason}`);
		}
	return problems;
}
