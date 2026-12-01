import { bundleFor, interpolate } from '@clinks/i18n-types/catalog';
import type { ProductTranslationKey } from '@clinks/i18n-types';
import type { ContractPdfLocale } from './model.ts';
export function labels(locale: ContractPdfLocale) {
	const bundle = bundleFor(locale);
	return (key: ProductTranslationKey, params: Record<string, string | number> = {}) =>
		interpolate(bundle.get(key) ?? key, params);
}
