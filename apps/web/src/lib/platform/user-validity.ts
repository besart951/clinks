import type { Attachment } from 'svelte/attachments';

export type FormControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

// One polite live region for the page: an error that appears when someone leaves a field is announced there a
// moment later, so it does not talk over the field that receives focus next. An error element that is shown,
// rather than changed, is not announced reliably by itself.
let region: HTMLElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let speaking: Element | null = null;

function liveRegion(): HTMLElement {
	if (!region?.isConnected) {
		region = document.createElement('div');
		region.setAttribute('aria-live', 'polite');
		region.className = 'sr-only';
		document.body.append(region);
	}
	return region;
}

function announce(text: string, owner: Element, locale: string) {
	const live = liveRegion();
	live.lang = locale;
	clearTimeout(timer);
	live.textContent = '';
	speaking = owner;
	timer = setTimeout(() => (live.textContent = text), 500);
}

// A field left by pressing a button shows its error only after the press: an error appearing on `focusout` would
// move the button between pointer down and up, and the click would be lost.
let pressing = false;
let watching = false;
const afterPress = new Set<() => void>();

function watchPresses() {
	if (watching) return;
	watching = true;
	const release = () => {
		pressing = false;
		const waiting = [...afterPress];
		afterPress.clear();
		// After the click that ends the press.
		setTimeout(() => waiting.forEach((run) => run()));
	};
	// A tap moves focus with the mouse events that follow the pointer events, so both count as a press.
	for (const down of ['pointerdown', 'mousedown']) document.addEventListener(down, () => (pressing = true), true);
	for (const up of ['pointerup', 'pointercancel', 'mouseup']) document.addEventListener(up, release, true);
}

function whenReleased(run: () => void) {
	if (pressing) afterPress.add(run);
	else queueMicrotask(run);
}

/** Clears a fixed field's announcement, so it is not found later when reading the page. */
function silence(owner: Element) {
	if (speaking !== owner) return;
	clearTimeout(timer);
	liveRegion().textContent = '';
	speaking = null;
}

export interface UserValidity {
	/** The id of the field's control; its error element is `<id>-error`, its format hint `<id>-format`. */
	id: string;
	/** Recheck existing errors in this language when it changes, without moving focus or reporting untouched fields. */
	locale: string;
	/** The message for a control the browser finds invalid (`required`, `type="email"`, `pattern` …). */
	describe: (control: FormControl) => string;
	/** The message to show, or '' once the control is valid again. */
	report: (message: string) => void;
}

/**
 * Shows the browser's own checks only after the person interacted with the field (`:user-invalid`): an empty
 * required field is not an error when a form opens. Keeps `aria-invalid` in step with it (it starts at «false»,
 * as Firefox and Safari would otherwise expose an untouched required field as invalid), lists the error in the
 * control's `aria-describedby` only while it is shown and announces it once through one live region.
 * An `aria-invalid="true"` set by the form itself (an error from saving) is left alone.
 */
export function userValidity({ id, locale, describe, report }: UserValidity): Attachment<HTMLElement> {
	return (field) => {
		const errorId = `${id}-error`;
		const formatId = `${id}-format`;
		let flagged = false;
		let announced = false;

		const control = () => {
			const element = field.ownerDocument.getElementById(id);
			return element?.matches('input, select, textarea') && field.contains(element) ? (element as FormControl) : null;
		};

		/** Lists the format hint and, with `shown`, the error; `shown: null` leaves the error as the form set it. */
		function describedBy(element: FormControl, shown: boolean | null) {
			const ids = (element.getAttribute('aria-describedby') ?? '').split(/\s+/u).filter(Boolean);
			if (field.ownerDocument.getElementById(formatId) && !ids.includes(formatId)) ids.unshift(formatId);
			if (shown === false && ids.includes(errorId)) ids.splice(ids.indexOf(errorId), 1);
			if (shown && !ids.includes(errorId)) ids.push(errorId);
			if (ids.length > 0) element.setAttribute('aria-describedby', ids.join(' '));
			else element.removeAttribute('aria-describedby');
		}

		function sync(announcing: boolean) {
			const element = control();
			if (!element) return;
			if (element.matches(':user-invalid')) {
				const message = describe(element);
				report(message);
				element.setAttribute('aria-invalid', 'true');
				describedBy(element, true);
				flagged = true;
				if (announcing && !announced) {
					announced = true;
					const label = element.labels?.[0]?.textContent?.trim();
					announce(label ? `${label}: ${message}` : message, element, locale);
				}
			} else if (flagged) {
				flagged = false;
				announced = false;
				report('');
				element.setAttribute('aria-invalid', 'false');
				describedBy(element, false);
				silence(element);
			} else {
				if (!element.hasAttribute('aria-invalid')) element.setAttribute('aria-invalid', 'false');
				describedBy(element, null);
			}
		}

		// After the component's own handlers have updated the page: an error from saving may just have been cleared.
		const leaving = () => whenReleased(() => sync(true));
		const typing = () => queueMicrotask(() => sync(false));
		// A failed submit flags every failing field; focus moving to the first one reads its error.
		const failed = () => {
			announced = true;
			queueMicrotask(() => sync(false));
		};
		watchPresses();
		field.addEventListener('focusout', leaving);
		field.addEventListener('change', leaving);
		field.addEventListener('input', typing);
		field.addEventListener('invalid', failed, true);
		queueMicrotask(() => sync(false));
		return () => {
			field.removeEventListener('focusout', leaving);
			field.removeEventListener('change', leaving);
			field.removeEventListener('input', typing);
			field.removeEventListener('invalid', failed, true);
			const element = control();
			if (element) silence(element);
		};
	};
}
