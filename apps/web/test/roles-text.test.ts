import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'vitest';
import { permissionAreas } from '@clinks/domain/permissions';
import { products } from '@clinks/domain/products';

const keys = new Set(
	Object.keys(
		JSON.parse(readFileSync(new URL('../../../localization/product-catalog.json', import.meta.url), 'utf8'))
			.translations.shared,
	),
);

it('names and explains every area of rights and describes every role template', () => {
	const missing = [
		...permissionAreas().flatMap(({ area }) => [`ui.ws.roles.area_${area}`, `ui.ws.roles.area_hint_${area}`]),
		...products.flatMap((product) => [
			`ui.ws.roles.group_${product.key}`,
			...product.templates.map((template) => `ui.ws.roles.about_${template.key.replace('.', '_')}`),
		]),
	].filter((key) => !keys.has(key));
	assert.deepEqual(missing, []);
});
