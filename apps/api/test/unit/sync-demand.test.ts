import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { syncGroups } from '@clinks/domain/sync-demand';
import { bookingTables, localTableNames, syncedTables } from '@clinks/sync-schema/tables';

const config = readFileSync(new URL('../../../../infra/powersync/sync-config.yaml', import.meta.url), 'utf8');
const definitions = Object.values(syncGroups).flatMap((group) =>
	group.streams.map((name) => ({ name, rights: group.anyOf })),
);

const projections: Record<string, string[]> = {
	system: ['system_status'],
	directory: ['memberships', 'users', 'sync_access'],
	booking_configuration: Object.keys(bookingTables),
	spitex_planning: ['appointments'],
	my_visits: ['appointments'],
};

// Read only the stream headers and SQL blocks in this repository's edition-3 layout.
// Unrecognised headers, missing queries and duplicates must fail the contract check.
function streams(source: string) {
	const [, body] = source.split(/^streams:\s*$/m);
	const entries = body
		.split(/(?=^ {2}[^\s#])/m)
		.filter((block) => block.trim() && !block.trimStart().startsWith('#'))
		.map((block) => {
			const name = block.match(/^ {2}(\w+):\s*$/m)?.[1];
			assert(name, 'Unrecognised stream header');
			const queries = block.split(/^ {4}query: \||^ {6}- /m).slice(1);
			assert(queries.length, name);
			return { name, queries };
		});
	assert.deepEqual(entries.map((entry) => entry.name).sort(), definitions.map((entry) => entry.name).sort());
	assert.equal(entries.length, new Set(entries.map((entry) => entry.name)).size);
	return entries;
}

describe('PowerSync demand contract', () => {
	it('matches all stream names, permission alternatives and projected tables', () => {
		const tables = new Set<string>();
		for (const { name, queries } of streams(config)) {
			const rights = definitions.find((entry) => entry.name === name)!.rights;
			const gates = new Set<string>();
			const outputs = new Set<string>();
			for (const query of queries) {
				const from = query.match(/\bFROM (\w+)(?: AS (\w+))?/);
				assert(from, name);
				const output = from[2] ?? from[1];
				outputs.add(output);
				if (name !== 'system') tables.add(output);
				const checks = [...query.matchAll(/'([\w.]+)' IN (?:s\.)?read_permissions/g)];
				if (rights.length) {
					assert.match(query, /\bsync_access\b/, name);
					assert(checks.length, 'Missing permission check in ' + name);
				}
				for (const [, right] of checks) gates.add(right);
			}
			if (name === 'tasks') {
				assert.equal(queries.length, 2);
				assert.match(queries[0], /report_visit_id IS NULL/);
				assert.match(queries[1], /report_recipient_id = auth.user_id\(\)/);
				assert.match(queries[1], /a.assignee_id = auth.user_id\(\)/);
				for (const right of ['calendar.read', 'spitex.read', 'planner.read'])
					assert(queries[1].includes("'" + right + "' IN s.read_permissions"));
			}
			assert.deepEqual(gates, new Set(name === 'tasks' ? [...rights, 'calendar.read', 'spitex.read'] : rights), name);
			const table = Object.entries(syncedTables).find(([table]) => table === name)?.[1];
			if (table?.read) assert(gates.has(table.read), name);
			assert.deepEqual(outputs, new Set(projections[name] ?? [name]), name);
		}
		assert.deepEqual(tables, new Set(localTableNames));
	});

	it('only signals access changes to the matching user and tenant on opted-in connections', () => {
		const directory = streams(config).find((entry) => entry.name === 'directory')!;
		const signals = directory.queries.filter((query) => query.includes('FROM sync_access'));
		assert.equal(signals.length, 1);
		assert.equal(
			signals[0].replace(/^\|/, '').trim().replace(/\s+/g, ' '),
			"SELECT id, tenant_id, read_permissions FROM sync_access WHERE user_id = auth.user_id() AND tenant_id = auth.parameter('tenant_id') AND connection.parameter('watch_access') = '1'",
		);
	});

	it('rejects an unmapped, removed or renamed stream', () => {
		assert.throws(() => streams(config + '\n  unplanned:\n    query: |\n      SELECT * FROM parties\n'));
		assert.throws(() => streams(config.slice(0, config.indexOf('  booking_configuration:'))));
		assert.throws(() => streams(config.replace('  invoices:', '  renamed:')));
	});

	it('keeps appointment contacts and invoice items in the expected payloads', () => {
		assert(syncedTables.appointments.columns.some((c) => c.column === 'party_id' && c.references === 'parties'));
		assert(syncedTables.invoices.columns.some((c) => c.column === 'lines' && c.type === 'json'));
		assert(syncedTables.invoices.columns.some((c) => c.column === 'appointment_ids' && c.type === 'json'));
	});
});
