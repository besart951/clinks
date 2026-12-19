/** Links only carry a known card name, never data or search values. */
export type ClientSection = 'insurance' | 'links' | 'order' | 'master';

export function focusClientSection(root: HTMLElement, section: ClientSection) {
	const trigger = root.querySelector<HTMLButtonElement>(
		`[data-section="client.${section}"] > [data-section-heading] button[aria-expanded]`,
	);
	if (!trigger) return;
	if (trigger.getAttribute('aria-expanded') === 'false') trigger.click();
	trigger.focus({ preventScroll: true });
	trigger.scrollIntoView({ block: 'center' });
}

export function sectionEntry(section: string | null) {
	return (root: HTMLElement) => {
		if (section !== 'insurance' && section !== 'links' && section !== 'order') return;
		// Wait for the router to finish its own focus and scroll restoration.
		const frame = requestAnimationFrame(() => focusClientSection(root, section));
		return () => cancelAnimationFrame(frame);
	};
}
