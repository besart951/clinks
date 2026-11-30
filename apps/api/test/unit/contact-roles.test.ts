import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { contactRoleAccess, contactRoles } from '@clinks/domain/contact-roles';

const config = readFileSync(new URL('../../../../infra/powersync/sync-config.yaml', import.meta.url), 'utf8');

describe('contact role streams', () => {
	it('sync each role only to who holds its read right, as contactRoleAccess says', () => {
		const streams = [
			...config.matchAll(/FROM contact_roles WHERE role = '(\w+)'[\s\S]*?'([\w.]+)' IN read_permissions/g),
		];
		const synced = Object.fromEntries(streams.map(([, role, permission]) => [role, permission]));
		assert.deepEqual(synced, Object.fromEntries(contactRoles.map((role) => [role, contactRoleAccess[role].see])));
	});
});
