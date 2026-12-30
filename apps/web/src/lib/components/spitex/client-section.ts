import { tick } from 'svelte';

/** Links only carry a known card name, never data or search values. */
export type ClientSection = 'insurance' | 'links' | 'order' | 'master';

const latest = new WeakMap<HTMLElement, symbol>();

/** Opening a card higher in the file can still be moving this heading. Ignore unrelated effects and spinners. */
function shiftingCards(root: HTMLElement, heading: HTMLElement) {
	return root.getAnimations({ subtree: true }).filter((animation) => {
		if (
			!(animation instanceof CSSTransition) ||
			animation.transitionProperty !== 'grid-template-rows' ||
			animation.playState !== 'running'
		)
			return false;
		const target = animation.effect instanceof KeyframeEffect && animation.effect.target;
		return target instanceof Element && heading.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_PRECEDING;
	});
}

export async function focusClientSection(root: HTMLElement, section: ClientSection) {
	const trigger = root.querySelector<HTMLButtonElement>(
		`[data-section="client.${section}"] > [data-section-heading] button[aria-expanded]`,
	);
	if (!trigger) return;

	const request = Symbol();
	latest.set(root, request);
	const origin = root.ownerDocument.activeElement;
	const current = () =>
		latest.get(root) === request && trigger.isConnected && root.ownerDocument.activeElement === origin;
	if (trigger.getAttribute('aria-expanded') === 'false') trigger.click();
	await tick();
	if (!current()) return;
	const shifting = shiftingCards(root, trigger);
	if (shifting.length) await Promise.allSettled(shifting.map((animation) => animation.finished));
	if (!current()) return;
	await trigger.scrollIntoView({ block: 'center', behavior: 'instant' });
	if (current()) trigger.focus({ preventScroll: true });
}

export function sectionEntry(section: string | null) {
	return (root: HTMLElement) => {
		if (section !== 'insurance' && section !== 'links' && section !== 'order') return;
		// Wait for the router to finish its own focus and scroll restoration.
		const frame = requestAnimationFrame(() => void focusClientSection(root, section));
		return () => {
			cancelAnimationFrame(frame);
			latest.delete(root);
		};
	};
}
