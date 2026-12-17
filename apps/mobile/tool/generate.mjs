import { defaultWeeklyTargetMinutes, weeklyTargetOn, dayBalance } from '../../../packages/domain/src/work-time.ts';
import { defaultVitalLimits } from '../../../packages/domain/src/care-record.ts';
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../../../', import.meta.url);
const read = (file) => JSON.parse(readFileSync(new URL(file, root), 'utf8'));
const paths = read('packages/contracts/openapi.json').paths;
const response = (path, method) => paths[path][method].responses['200'].content['application/json'].schema;
const models = {
	TeamMessage: response('/team/messages', 'get').items,
	SessionTokens: response('/auth/refresh', 'post'),
	TenantSummary: response('/me', 'get').properties.tenants.items,
};
let output = '// Generated from packages/contracts/openapi.json. Run node tool/generate.mjs.\n';
for (const [name, schema] of Object.entries(models)) {
	const fields = Object.entries(schema.properties)
		.filter(([key]) => name !== 'TenantSummary' || ['id', 'name', 'industry', 'enabledModules'].includes(key))
		.map(([key, prop]) => {
			const optional = !schema.required.includes(key) || (Array.isArray(prop.type) && prop.type.includes('null'));
			const kind = Array.isArray(prop.type) ? prop.type.find((type) => type !== 'null') : prop.type;
			const type = { string: 'String', boolean: 'bool', array: 'List<String>' }[kind];
			if (!type || (kind === 'array' && prop.items.type !== 'string')) throw Error('Unsupported property ' + key);
			return {
				key,
				type: type + (optional ? '?' : ''),
				value:
					kind === 'array'
						? `List<String>.from(json['${key}'] as List)`
						: `json['${key}'] as ${type}${optional ? '?' : ''}`,
			};
		});
	output +=
		`class ${name} {\n` +
		fields.map((f) => `  final ${f.type} ${f.key};\n`).join('') +
		`  ${name}.fromJson(Map<String, dynamic> json)\n      : ` +
		fields.map((f) => `${f.key} = ${f.value}`).join(',\n        ') +
		';\n}\n\n';
}
emit('models.g.dart', output.trimEnd() + '\n');
emit(
	'limits.g.dart',
	`// Generated from @clinks/domain/care-record.\nconst defaultVitalLimits = <String, Map<String, int>>${JSON.stringify(defaultVitalLimits, null, 2)};\n`,
);
const schedule = [
	{ validFrom: '2026-04-01', weeklyTargetMinutes: 2016 },
	{ validFrom: '2026-01-01', weeklyTargetMinutes: 2400 },
];
const days = [
	['2026-01-05', [], false],
	['2025-12-29', schedule, false],
	['2026-04-01', schedule, false],
	['2026-04-02', schedule, true],
	['2026-04-04', schedule, false],
];
emit(
	'domain/time_rules.g.dart',
	`// Generated from @clinks/domain/work-time.\nconst defaultWeeklyTargetMinutes = ${defaultWeeklyTargetMinutes};\n`,
);
emit(
	'../test/time_cases.g.dart',
	`// Generated from @clinks/domain/work-time.\nconst targetCases = ${JSON.stringify(
		days.map(([date, targets, off]) => ({
			date,
			targets,
			off,
			expected: dayBalance(
				date,
				off ? { kind: 'off', half: false } : undefined,
				[],
				weeklyTargetOn(targets, date),
				date + 'T12:00:00Z',
			).target,
		})),
		null,
		2,
	)};\n`,
);
const catalog = Object.assign({}, ...Object.values(read('localization/product-catalog.json').translations));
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
	'ui.ws.auth.verify_submit',
	'ui.ws.mobile.existing',
	'ui.ws.mobile.config',
];
for (const key of keys) if (!catalog[key]) throw Error('Unknown catalog key ' + key);
emit(
	'strings.g.dart',
	'// Generated from localization/product-catalog.json.\nconst labels = <String, List<String>>{\n' +
		keys
			.map(
				(key) =>
					`  '${key}': [${['de-CH', 'en-US'].map((locale) => JSON.stringify(catalog[key][locale]).replaceAll('$', '\\$')).join(', ')}],`,
			)
			.join('\n') +
		'\n};\n',
);

function emit(name, value) {
	const path = new URL('apps/mobile/lib/' + name, root);
	if (process.argv.includes('--check')) {
		if (readFileSync(path, 'utf8') !== value)
			throw Error('Regenerate ' + name + ' with node apps/mobile/tool/generate.mjs');
	} else writeFileSync(path, value);
}

// Reuse the generated PowerSync projection, including the restricted visit views.
const source = readFileSync(new URL('packages/sync-schema/src/powersync-schema.generated.ts', root), 'utf8');
const tables = [...source.matchAll(/export const (\w+) = new Table\(\s*\{([^}]+)\}/g)];
const selected = new Set(
	'parties party_people party_addresses party_contact_points party_roles appointments visit_parties visit_party_addresses visit_party_contact_points medications vital_signs vital_limits visit_services care_orders physio_notes spitex_notes work_time_blocks work_time_days work_time_weeks work_time_accounts employee_target_times tasks users memberships documents expenses notifications contact_comments'.split(
		' ',
	),
);
const definitions = [];
for (const [, name, fields] of tables) {
	if (!selected.delete(name)) continue;
	const cols = [...fields.matchAll(/(\w+): column\.(\w+)/g)].map(([, key, type]) => `    Column.${type}('${key}'),`);
	if (!cols.length) throw Error(name);
	definitions.push(`  Table('${name}', [\n${cols.join('\n')}\n  ]),`);
}
if (selected.size) throw Error([...selected].join(', '));
emit(
	'schema.g.dart',
	`// Generated from @clinks/sync-schema.\nimport 'package:powersync/powersync.dart';\n\nconst workspaceSchema = Schema([\n${definitions.join('\n')}\n  Table.localOnly('pending_actions', [\n    Column.text('kind'),\n    Column.text('payload'),\n    Column.text('failure'),\n  ]),\n]);\n`,
);
