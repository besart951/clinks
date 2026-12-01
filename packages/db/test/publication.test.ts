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
		expect(tables).toEqual(
			expect.arrayContaining([
				'sync_access',
				'memberships',
				'users',
				'parties',
				'party_people',
				'party_organizations',
				'party_employments',
				'party_contact_points',
				'party_addresses',
				'party_roles',
				'client_facets',
				'patient_facets',
				'employee_facets',
				'finance_facets',
				'referrer_facets',
				'party_links',
			]),
		);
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

it('rejects a restored database missing any contact privilege needed by the API', async () => {
	const database = await createTestDatabase();
	const owner = new pg.Client({ connectionString: database.ownerUrl });
	try {
		await owner.connect();
		const verifyRestore = await readFile(
			new URL('../../../infra/production/verify-restored-database.sql', import.meta.url),
			'utf8',
		);
		await owner.query(verifyRestore);
		await owner.query('RESET ROLE');
		for (const privilege of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
			await owner.query('BEGIN');
			try {
				await owner.query(`REVOKE ${privilege} ON parties FROM clinks_app`);
				await expect(owner.query(verifyRestore)).rejects.toThrow('application privileges are incomplete');
			} finally {
				await owner.query('ROLLBACK');
			}
		}
		for (const change of [
			'GRANT UPDATE ON newsletter_consents TO clinks_app',
			'GRANT DELETE ON newsletter_consents TO clinks_api',
			'REVOKE INSERT ON newsletter_consents FROM clinks_app',
			'REVOKE SELECT ON newsletter_consents FROM clinks_app',
			'ALTER TABLE newsletter_consents DROP COLUMN email',
			'ALTER TABLE parties DROP COLUMN newsletter_email',
		]) {
			await owner.query('BEGIN');
			try {
				await owner.query(change);
				await expect(owner.query(verifyRestore)).rejects.toThrow('application privileges are incomplete');
			} finally {
				await owner.query('ROLLBACK');
			}
		}
	} finally {
		await owner.end();
		await database.drop();
	}
});
