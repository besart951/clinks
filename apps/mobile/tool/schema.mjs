/** Only the mobile subset is replicated. The outbox belongs exclusively to this device. */
export function renderMobileSchema(tables) {
	const selected = new Set(
		'parties party_people party_addresses party_contact_points party_roles appointments visit_parties visit_party_addresses visit_party_contact_points medications vital_signs vital_limits visit_services care_orders physio_notes spitex_notes work_time_blocks work_time_days work_time_weeks work_time_accounts employee_target_times tasks users memberships documents expenses notifications contact_comments'.split(
			' ',
		),
	);
	const definitions = [];

	for (const { name, columns } of tables) {
		if (!selected.delete(name)) continue;
		const cols = columns.map(({ name, type }) => `    Column.${type}('${name}'),`);
		if (!cols.length) throw Error(name);
		definitions.push(`  Table('${name}', [\n${cols.join('\n')}\n  ]),`);
	}
	if (selected.size) throw Error([...selected].join(', '));
	return `// Generated from @clinks/sync-schema.\nimport 'package:powersync/powersync.dart';\n\nconst workspaceSchema = Schema([\n${definitions.join('\n')}\n  Table.localOnly('pending_actions', [\n    Column.text('kind'),\n    Column.text('payload'),\n    Column.text('failure'),\n  ]),\n]);\n`;
}
