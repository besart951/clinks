import type { Attachment } from 'svelte/attachments';

/**
 * Formats an input while typing without moving the caret: only when the caret is at the end (the usual case when
 * typing) is the whole value reformatted at once; an edit in the middle is formatted when the field is left.
 * Runs before `bind:value` reads the field (capture listener), so the bound value is always the formatted one.
 * Text being composed with an IME is left alone until it is committed.
 */
export function formatted(format: (value: string) => string): Attachment<HTMLInputElement> {
	return (input) => {
		const apply = () => {
			const next = format(input.value);
			if (next !== input.value) input.value = next;
		};
		const typing = (event: Event) => {
			if ((event as InputEvent).isComposing) return;
			const atEnd = input.selectionStart === input.value.length && input.selectionEnd === input.value.length;
			if (atEnd) apply();
		};
		const leaving = () => {
			const before = input.value;
			apply();
			// Tell `bind:value` about a change made after the last keystroke.
			if (input.value !== before) input.dispatchEvent(new Event('input', { bubbles: true }));
		};
		input.addEventListener('input', typing, { capture: true });
		input.addEventListener('blur', leaving);
		return () => {
			input.removeEventListener('input', typing, { capture: true });
			input.removeEventListener('blur', leaving);
		};
	};
}
