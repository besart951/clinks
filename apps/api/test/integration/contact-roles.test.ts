import assert from 'node:assert/strict';
import { inScope } from '@clinks/db/scope';
import { contactRoleAccess, contactRoles } from '@clinks/domain/contact-roles';
import { clientStatuses } from '@clinks/domain/client-status';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { uuid } from '../../src/crypto.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
let admin: Awaited<ReturnType<Api['administrator']>>;

beforeAll(async () => {
	api = await startApi();
	admin = await api.administrator('roles-admin@example.ch', 'Spitex und Physio AG');
});

afterAll(async () => {
	await api?.stop();
});

function write(token: string, ops: unknown[]) {
	return api.client().call('POST', '/sync/write', { token, body: { ops } });
}

const contact = (lastName: string) => ({
	kind: 'person',
	first_name: 'Rosa',
	last_name: lastName,
	company_name: '',
	email: '',
	phone: '',
	address: JSON.stringify({ street: '', houseNumber: '', zip: '', city: '' }),
	birth_date: null,
	notes: '',
	archived: 0,
});

async function userId(email: string) {
	return (await api.owner.selectFrom('users').select('id').where('email', '=', email).executeTakeFirstOrThrow()).id;
}

/** The roles a user sees under row-level security, as `contact:role`. */
function visibleRoles(user: string) {
	return inScope(api.db, { tenantId: admin.tenantId, userId: user }, (tx) =>
		tx.selectFrom('contact_roles').select(['contactId', 'role']).execute(),
	).then((rows) => rows.map((row) => `${row.contactId}:${row.role}`).sort());
}

describe('contact roles', () => {
	it('keep the database check and read rights in step with the domain', async () => {
		const check = await sql<{ definition: string }>`
			SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
			WHERE conrelid = 'contact_roles'::regclass AND contype = 'c'`.execute(api.owner);
		const values = (definition: string) => [...definition.matchAll(/'(\w+)'/g)].map((match) => match[1]).sort();
		const roles = check.rows.find((row) => !row.definition.includes('status'))!;
		assert.deepEqual(values(roles.definition), [...contactRoles].sort());
		// The status check names the client role and the statuses of `client-status.ts`.
		const statuses = check.rows.find((row) => row.definition.includes('status'))!;
		assert.deepEqual(values(statuses.definition), ['client', ...clientStatuses].sort());
		for (const role of contactRoles) {
			const permission = await sql<{
				permission: string;
			}>`SELECT contact_role_permission(${role}) AS permission`.execute(api.owner);
			assert.equal(permission.rows[0]!.permission, contactRoleAccess[role].see, role);
		}
	});

	it('shows and sets a role only with its module and rights: a Physio patient never reaches Spitex', async () => {
		const [rosa, anna] = [uuid(), uuid()];
		const [client, patient] = [uuid(), uuid()];
		const created = await write(admin.token, [
			{ op: 'PUT', table: 'contacts', id: rosa, data: contact('Beide') },
			{ op: 'PUT', table: 'contacts', id: anna, data: contact('Neu') },
			{ op: 'PUT', table: 'contact_roles', id: client, data: { contact_id: rosa, role: 'client' } },
			{ op: 'PUT', table: 'contact_roles', id: patient, data: { contact_id: rosa, role: 'patient' } },
		]);
		assert.equal(created.status, 200, JSON.stringify(created.body));

		const office = await api.member(admin, 'spitex-office@example.ch', [
			'contacts.read',
			'contacts.write',
			'spitex.read',
			'spitex.write',
		]);
		const officeId = await userId('spitex-office@example.ch');
		assert.deepEqual(await visibleRoles(officeId), [`${rosa}:client`]);

		// Spitex may make Anna a client, not a patient, and cannot remove the patient role it does not see.
		const own = uuid();
		assert.equal(
			(
				await write(office.token, [
					{ op: 'PUT', table: 'contact_roles', id: own, data: { contact_id: anna, role: 'client' } },
				])
			).status,
			200,
		);
		const refused = await write(office.token, [
			{ op: 'PUT', table: 'contact_roles', id: uuid(), data: { contact_id: anna, role: 'patient' } },
		]);
		assert.equal(refused.status, 403, JSON.stringify(refused.body));
		assert.equal((await write(office.token, [{ op: 'DELETE', table: 'contact_roles', id: patient }])).status, 200);
		const adminId = await userId('roles-admin@example.ch');
		assert.ok((await visibleRoles(adminId)).includes(`${rosa}:patient`));

		// A role is set or removed, never changed; setting it twice keeps one row.
		const changed = await write(office.token, [
			{ op: 'PATCH', table: 'contact_roles', id: own, data: { role: 'referrer' } },
		]);
		assert.equal(changed.status, 403);
		const again = await write(office.token, [
			{ op: 'PUT', table: 'contact_roles', id: uuid(), data: { contact_id: anna, role: 'client' } },
		]);
		assert.equal(again.status, 200, JSON.stringify(again.body));
		assert.equal((await visibleRoles(officeId)).filter((entry) => entry === `${anna}:client`).length, 1);

		// A reader without the write right sees the role but cannot set it.
		const reader = await api.member(admin, 'spitex-reader@example.ch', ['contacts.read', 'spitex.read']);
		const read = await write(reader.token, [
			{ op: 'PUT', table: 'contact_roles', id: uuid(), data: { contact_id: rosa, role: 'referrer' } },
		]);
		assert.equal(read.status, 403);
	});

	it('hides the roles of a module that is not booked, also from the administrator', async () => {
		await api.owner
			.updateTable('tenants')
			.set({ enabledModules: ['finance', 'planner', 'mail', 'spitex'] })
			.where('id', '=', admin.tenantId)
			.execute();
		const adminId = await userId('roles-admin@example.ch');
		assert.ok((await visibleRoles(adminId)).every((entry) => !entry.endsWith(':patient')));
		const anna = (
			await api.owner.selectFrom('contacts').select('id').where('lastName', '=', 'Neu').executeTakeFirstOrThrow()
		).id;
		const refused = await write(admin.token, [
			{ op: 'PUT', table: 'contact_roles', id: uuid(), data: { contact_id: anna, role: 'patient' } },
		]);
		assert.equal(refused.status, 403);
	});
});
