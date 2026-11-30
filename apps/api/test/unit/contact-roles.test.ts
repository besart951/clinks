import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { contactRoleAccess, contactRoles } from '@clinks/domain/contact-roles';
import { careKinds } from '@clinks/domain/contact-links';

const config = readFileSync(new URL('../../../../infra/powersync/sync-config.yaml', import.meta.url), 'utf8');

/** Per stream query of `table`: the role it filters on (`none` for rows without a role) and the read right it needs. */
function synced(table: string) {
	const query = new RegExp(
		`FROM ${table} WHERE role (?:= '(\\w+)'|IS NULL)[\\s\\S]*?'([\\w.]+)' IN read_permissions`,
		'g',
	);
	return Object.fromEntries([...config.matchAll(query)].map(([, role, permission]) => [role ?? 'none', permission]));
}

const expected = Object.fromEntries(contactRoles.map((role) => [role, contactRoleAccess[role].see]));

describe('contact role streams', () => {
	it('sync each role only to who holds its read right, as contactRoleAccess says', () => {
		assert.deepEqual(synced('contact_roles'), expected);
	});

	it('sync label groups, options and links bound to a role like the role, the rest with the contacts', () => {
		for (const table of ['contact_label_groups', 'contact_labels', 'contact_links'])
			assert.deepEqual(synced(table), { ...expected, none: 'contacts.read' }, table);
	});

	it('give staff exactly the care kinds of their clients’ links, and their contacts', () => {
		for (const stream of ['FROM contact_links AS visit_links', 'FROM contact_links l']) {
			const matches = [
				...config.matchAll(new RegExp(`${stream}[\\s\\S]*?kind = '(\\w+)' AND (?:l\\.)?role (IS NULL|= '\\w+')`, 'g')),
			];
			const kinds = [...new Set(matches.map(([, kind]) => kind))];
			const roles = [...new Set(matches.map(([, , role]) => role))];
			assert.deepEqual(kinds.sort(), [...careKinds].sort(), stream);
			assert.deepEqual(roles.sort(), ["= 'client'", 'IS NULL'], stream);
		}
	});
});
