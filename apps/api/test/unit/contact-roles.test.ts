import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { facetAccess, facetKeys } from '@clinks/domain/party-facets';
import { partyCareKinds } from '@clinks/domain/party-links';
import { partyRoleAccess, partyRoles } from '@clinks/domain/party-roles';

const config = readFileSync(new URL('../../../../infra/powersync/sync-config.yaml', import.meta.url), 'utf8');

/** Per stream query of `table`: the role it filters on (`none` for rows without a role) and the read right it needs. */
function synced(table: string) {
	const query = new RegExp(
		`FROM ${table} WHERE role (?:= '(\\w+)'|IS NULL)[\\s\\S]*?'([\\w.]+)' IN read_permissions`,
		'g',
	);
	return Object.fromEntries([...config.matchAll(query)].map(([, role, permission]) => [role ?? 'none', permission]));
}

const expected = Object.fromEntries(partyRoles.map((role) => [role, partyRoleAccess[role].see]));

describe('party role and facet streams', () => {
	it('sync each role only to who holds its read right, as partyRoleAccess says', () => {
		assert.deepEqual(synced('party_roles'), expected);
	});

	it('sync each facet table strictly with its read right from facetAccess', () => {
		const facetTables = {
			client: 'client_facets',
			patient: 'patient_facets',
			employee: 'employee_facets',
			finance: 'finance_facets',
			referrer: 'referrer_facets',
		} as const;
		for (const key of facetKeys) {
			const table = facetTables[key];
			const match = config.match(
				new RegExp(`SELECT \\* FROM ${table} WHERE tenant_id[\\s\\S]*?'([\\w.]+)' IN read_permissions`),
			);
			assert.equal(match?.[1], facetAccess[key].see, table);
		}
	});

	it('sync label groups, options and links bound to a role like the role, the rest with the parties', () => {
		for (const table of ['contact_label_groups', 'contact_labels', 'party_links'])
			assert.deepEqual(synced(table), { ...expected, none: 'contacts.read' }, table);
	});

	it('give staff exactly the care kinds of their clients’ links, and their parties', () => {
		for (const stream of ['FROM party_links AS visit_links', 'FROM party_links l']) {
			const matches = [
				...config.matchAll(new RegExp(`${stream}[\\s\\S]*?kind = '(\\w+)' AND (?:l\\.)?role (IS NULL|= '\\w+')`, 'g')),
			];
			const kinds = [...new Set(matches.map(([, kind]) => kind))];
			const roles = [...new Set(matches.map(([, , role]) => role))];
			assert.deepEqual(kinds.sort(), [...partyCareKinds].sort(), stream);
			assert.deepEqual(roles.sort(), ["= 'client'", 'IS NULL'], stream);
		}
	});
});
