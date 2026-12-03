import type { Attachment } from 'svelte/attachments';

/**
 * A toolbar is one tab stop: Tab enters at the last used control, arrow keys, Home and End move between its
 * buttons (modern-web-guidance «toolbar»; `focusgroup` is not Baseline yet, so this is the roving-tabindex fallback).
 */
export const rovingToolbar: Attachment<HTMLElement> = (toolbar) => {
	const buttons = () => [...toolbar.querySelectorAll<HTMLButtonElement>('button:not([disabled])')];
	let current = 0;
	function sync() {
		const all = buttons();
		current = Math.min(current, all.length - 1);
		all.forEach((button, index) => (button.tabIndex = index === current ? 0 : -1));
	}
	function focusin(event: FocusEvent) {
		const index = buttons().indexOf(event.target as HTMLButtonElement);
		if (index >= 0) current = index;
		sync();
	}
	function keydown(event: KeyboardEvent) {
		const all = buttons();
		const index = all.indexOf(document.activeElement as HTMLButtonElement);
		if (index < 0) return;
		const next =
			event.key === 'ArrowRight'
				? index + 1
				: event.key === 'ArrowLeft'
					? index - 1
					: event.key === 'Home'
						? 0
						: event.key === 'End'
							? all.length - 1
							: null;
		if (next === null) return;
		event.preventDefault();
		current = (next + all.length) % all.length;
		sync();
		all[current].focus();
	}
	sync();
	const observer = new MutationObserver(sync);
	observer.observe(toolbar, { childList: true, subtree: true });
	toolbar.addEventListener('focusin', focusin);
	toolbar.addEventListener('keydown', keydown);
	return () => {
		observer.disconnect();
		toolbar.removeEventListener('focusin', focusin);
		toolbar.removeEventListener('keydown', keydown);
	};
};
