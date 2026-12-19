import { tick } from 'svelte';
/** Run native constraints through FormField, then move to the first control with an error. */
export async function focusAuthError(form: HTMLFormElement) {
	await tick();
	form.querySelector<HTMLElement>(':invalid:not(fieldset),[aria-invalid="true"],[role="alert"]')?.focus();
}
