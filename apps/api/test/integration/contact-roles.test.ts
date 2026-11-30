import assert from 'node:assert/strict';
import { inScope } from '@clinks/db/scope';
import { partyRoleAccess, partyRoles } from '@clinks/domain/party-roles';
import { canSeeFacet, canSetFacet } from '@clinks/domain/party-facets';
import { clientStatuses } from '@clinks/domain/client-status';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { uuid } from '../../src/crypto.ts';
import { personPartyOps } from './fixtures.ts';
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

async function userId(email: string) {
	return (await api.owner.selectFrom('users').select('id').where('email', '=', email).executeTakeFirstOrThrow()).id;
}

/** The roles a user sees under row-level security, as `partyId:role`. */
function visibleRoles(user: string) {
	return inScope(api.db, { tenantId: admin.tenantId, userId: user }, (tx) =>
		tx.selectFrom('party_roles').select(['partyId', 'role']).execute(),
	).then((rows) => rows.map((row) => `${row.partyId}:${row.role}`).sort());
}

describe('party roles and facet access', () => {
	it('keep the database check and read rights in step with the domain', async () => {
		const check = await sql<{ definition: string }>`
			SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
			WHERE conrelid = 'party_roles'::regclass AND contype = 'c'`.execute(api.owner);
		const values = (definition: string) => [...definition.matchAll(/'(\w+)'/g)].map((match) => match[1]).sort();
		const roles = check.rows.find((row) => !row.definition.includes('status'))!;
		assert.deepEqual(values(roles.definition), [...partyRoles].sort());
		// The status check names the client role and the statuses of `client-status.ts`.
		const statuses = check.rows.find((row) => row.definition.includes('status'))!;
		assert.deepEqual(values(statuses.definition), ['client', ...clientStatuses].sort());
		for (const role of partyRoles) {
			const permission = await sql<{
				permission: string;
			}>`SELECT party_role_permission(${role}) AS permission`.execute(api.owner);
			assert.equal(permission.rows[0]!.permission, partyRoleAccess[role].see, role);
		}
	});

	it('shows and sets a role and its facet only with its module and rights: a Physio patient never reaches Spitex', async () => {
		const rosa = personPartyOps({ firstName: 'Rosa', lastName: 'Beide', email: '' });
		const anna = personPartyOps({ firstName: 'Rosa', lastName: 'Neu', email: '' });
		const [client, patient] = [uuid(), uuid()];
		const created = await write(admin.token, [
			...rosa.ops,
			...anna.ops,
			{ op: 'PUT', table: 'party_roles', id: client, data: { party_id: rosa.id, role: 'client', status: 'active' } },
			{ op: 'PUT', table: 'party_roles', id: patient, data: { party_id: rosa.id, role: 'patient' } },
			{
				op: 'PUT',
				table: 'patient_facets',
				id: uuid(),
				data: {
					party_id: rosa.id,
					ahv_number: '756.1111.2222.33',
					insurance_number: '',
					billing_mode: 'tiers_garant',
					referral_note: 'Vertraulich Physio',
				},
			},
		]);
		assert.equal(created.status, 200, JSON.stringify(created.body));

		const office = await api.member(admin, 'spitex-office@example.ch', [
			'contacts.read',
			'contacts.write',
			'spitex.read',
			'spitex.write',
		]);
		const officeId = await userId('spitex-office@example.ch');
		const visible = await visibleRoles(officeId);
		assert.ok(visible.includes(`${rosa.id}:client`));
		assert.ok(!visible.includes(`${rosa.id}:patient`));

		// Spitex office cannot read patient_facets via RLS and cannot write patient_facets via sync.
		const leakedPatients = await inScope(api.db, { tenantId: admin.tenantId, userId: officeId }, (tx) =>
			tx.selectFrom('patient_facets').select('id').execute(),
		);
		assert.equal(leakedPatients.length, 0);
		assert.equal(
			canSeeFacet('patient', {
				grants: (p) => ['contacts.read', 'contacts.write', 'spitex.read', 'spitex.write'].includes(p),
				booked: () => true,
			}),
			false,
		);
		assert.equal(
			canSetFacet('client', {
				grants: (p) => ['contacts.read', 'contacts.write', 'spitex.read', 'spitex.write'].includes(p),
				booked: (m) => m === 'spitex',
			}),
			true,
		);

		// Spitex may make Anna a client, not a patient, and cannot remove the patient role it does not see.
		const own = uuid();
		assert.equal(
			(
				await write(office.token, [
					{ op: 'PUT', table: 'party_roles', id: own, data: { party_id: anna.id, role: 'client', status: 'active' } },
				])
			).status,
			200,
		);
		const refused = await write(office.token, [
			{ op: 'PUT', table: 'party_roles', id: uuid(), data: { party_id: anna.id, role: 'patient' } },
		]);
		assert.equal(refused.status, 403, JSON.stringify(refused.body));
		const refusedFacet = await write(office.token, [
			{
				op: 'PUT',
				table: 'patient_facets',
				id: uuid(),
				data: {
					party_id: anna.id,
					ahv_number: '',
					insurance_number: '',
					billing_mode: null,
					referral_note: '',
				},
			},
		]);
		assert.equal(refusedFacet.status, 403);
		assert.equal((await write(office.token, [{ op: 'DELETE', table: 'party_roles', id: patient }])).status, 200);
		const adminId = await userId('roles-admin@example.ch');
		assert.ok((await visibleRoles(adminId)).includes(`${rosa.id}:patient`));

		// Employee role requires team.manage to set, visible with contacts.read.
		assert.equal(
			(
				await write(office.token, [
					{ op: 'PUT', table: 'party_roles', id: uuid(), data: { party_id: anna.id, role: 'employee' } },
				])
			).status,
			403,
		);
		assert.equal(
			(
				await write(admin.token, [
					{ op: 'PUT', table: 'party_roles', id: uuid(), data: { party_id: anna.id, role: 'employee' } },
				])
			).status,
			200,
		);
		assert.ok((await visibleRoles(officeId)).includes(`${anna.id}:employee`));

		// A role is set or removed, never changed; setting it twice keeps one row.
		const changed = await write(office.token, [
			{ op: 'PATCH', table: 'party_roles', id: own, data: { role: 'referrer' } },
		]);
		assert.equal(changed.status, 403);
		const again = await write(office.token, [
			{ op: 'PUT', table: 'party_roles', id: uuid(), data: { party_id: anna.id, role: 'client' } },
		]);
		assert.equal(again.status, 200, JSON.stringify(again.body));
		assert.equal((await visibleRoles(officeId)).filter((entry) => entry === `${anna.id}:client`).length, 1);

		// A reader without the write right sees the role but cannot set it.
		const reader = await api.member(admin, 'spitex-reader@example.ch', ['contacts.read', 'spitex.read']);
		const read = await write(reader.token, [
			{ op: 'PUT', table: 'party_roles', id: uuid(), data: { party_id: rosa.id, role: 'referrer' } },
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
			await api.owner.selectFrom('parties').select('id').where('displayName', '=', 'Rosa Neu').executeTakeFirstOrThrow()
		).id;
		const refused = await write(admin.token, [
			{ op: 'PUT', table: 'party_roles', id: uuid(), data: { party_id: anna, role: 'patient' } },
		]);
		assert.equal(refused.status, 403);
	});
});
