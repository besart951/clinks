import type { FormControl } from '#lib/platform/user-validity';

type Translate = (key: string, params?: { [name: string]: string | number }) => string;

/**
 * The message for a control the browser finds invalid, worded as an error that says how to fix it. The browser's
 * own `validationMessage` is in the browser's language, so only a message the form set itself
 * (`setCustomValidity`) is shown as it is.
 */
export function validityMessage(control: FormControl, t: Translate, format?: string): string {
	const { validity } = control;
	if (validity.customError) return control.validationMessage;
	if (validity.valueMissing) return t('ui.ws.validation.required');
	if (validity.typeMismatch) return t(control.type === 'url' ? 'ui.ws.validation.url' : 'ui.ws.validation.email');
	if (validity.patternMismatch)
		return format ? t('ui.ws.validation.pattern_format', { format }) : t('ui.ws.validation.pattern');
	if (validity.tooShort && control instanceof HTMLInputElement)
		return t('ui.ws.validation.too_short', { min: control.minLength });
	if ((validity.rangeUnderflow || validity.rangeOverflow) && control instanceof HTMLInputElement) {
		const { min, max } = control;
		if (min && max) return t('ui.ws.validation.range', { min, max });
		return min ? t('ui.ws.validation.min', { min }) : t('ui.ws.validation.max', { max });
	}
	if (validity.badInput || validity.stepMismatch) return t('ui.ws.validation.number');
	return t('ui.ws.validation.pattern');
}
