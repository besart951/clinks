import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { expect, it } from 'vitest';
import { createTestDatabase } from '../src/testing.ts';

it('publishes active sync stream inputs and requires a cross-tenant operational role', async () => {
	const database = await createTestDatabase();
	const owner = new pg.Client({ connectionString: database.ownerUrl });
	const api = new pg.Client({ connectionString: database.appUrl });
	try {
		await owner.connect();
		await api.connect();
		const { rows } = await owner.query<{ tablename: string }>(
			"SELECT tablename FROM pg_publication_tables WHERE pubname = 'powersync'",
		);
		const tables = rows.map(({ tablename }) => tablename);
		expect(tables).toEqual(expect.arrayContaining(['sync_access', 'memberships', 'users', 'contacts']));
		expect(tables).not.toContain('roles');
		expect(tables).not.toContain('tenants');

		const roleCheck = await readFile(
			new URL('../../../infra/production/require-cross-tenant-role.sql', import.meta.url),
			'utf8',
		);
		await owner.query(roleCheck);
		await expect(api.query(roleCheck)).rejects.toThrow('BYPASSRLS');
	} finally {
		await Promise.all([owner.end(), api.end()]);
		await database.drop();
	}
});
