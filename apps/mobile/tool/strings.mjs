/** Keys used in mobile screens and notifications, in the catalog's original order. */
export function renderMobileStrings({ translations }) {
	const catalog = Object.assign({}, ...Object.values(translations));
	const keys = [
		...Object.keys(catalog).filter((key) => key.startsWith('ui.mobile.') || key.startsWith('ui.ws.notification.')),
		'ui.email',
		'ui.password',
		'ui.sign_in',
		'ui.sign_out',
		'ui.tenants',
		'ui.ws.auth.code',
		'ui.ws.auth.back_to_login',
		'ui.ws.auth.show_password',
		'ui.ws.auth.hide_password',
		'ui.ws.module.contacts',
		'ui.ws.contacts.empty_title',
		'ui.loading',
		'ui.load_more',
		'ui.ws.state.error_title',
		'error.internal',
		'error.ws.offline',
		'error.ws.expense.amount_limit',
		'ui.ws.auth.verify_submit',
		'ui.ws.mobile.existing',
		'ui.ws.mobile.config',
	];
	for (const key of keys) if (!catalog[key]) throw Error('Unknown catalog key ' + key);
	return (
		'// Generated from localization/product-catalog.json.\nconst labels = <String, List<String>>{\n' +
		keys
			.map(
				(key) =>
					`  '${key}': [${['de-CH', 'en-US'].map((locale) => JSON.stringify(catalog[key][locale]).replaceAll('$', '\\$')).join(', ')}],`,
			)
			.join('\n') +
		'\n};\n'
	);
}
