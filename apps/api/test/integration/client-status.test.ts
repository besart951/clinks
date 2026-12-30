import assert from 'node:assert/strict';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { uuid } from '../../src/crypto.ts';
import { personPartyOps } from './fixtures.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
let admin: Awaited<ReturnType<Api['administrator']>>;

beforeAll(async () => {
	api = await startApi();
	admin = await api.administrator('status-admin@example.ch', 'Spitex Status');
});

afterAll(async () => {
	await api?.stop();
});

const write = (ops: unknown[], token = admin.token) =>
	api.client().call('POST', '/sync/write', { token, body: { ops } });

const visit = (partyId: string) => ({
	op: 'PUT',
	table: 'appointments',
	id: uuid(),
	data: {
		title: 'Einsatz',
		kind: 'spitex',
		status: 'planned',
		party_id: partyId,
		starts_at: '2026-12-10T08:00:00.000Z',
		ends_at: '2026-12-10T08:45:00.000Z',
		location: '',
		notes: '',
		service: 'basic_care',
	},
});

const need = (partyId: string) => ({
	op: 'PUT',
	table: 'spitex_visit_needs',
	id: uuid(),
	data: {
		party_id: partyId,
		title: 'Grundpflege',
		notes: '',
		starts_on: '2026-12-14',
		ends_on: '2026-12-18',
		weekdays: JSON.stringify([1]),
		start_time: '08:00',
		duration_minutes: 30,
	},
});

describe('client status', () => {
	it('plans visits and needs by the client’s status, kept in sync across party_roles and client_facets', async () => {
		const client = personPartyOps({ email: 'status@example.ch' });
		const role = uuid();
		await write([
			...client.ops,
			{ op: 'PUT', table: 'party_roles', id: role, data: { party_id: client.id, role: 'client', status: 'inquiry' } },
		]);
		// An inquiry gets a first visit, not yet a recurring need.
		assert.equal((await write([visit(client.id)])).status, 200);
		const early = await write([need(client.id)]);
		assert.equal(early.status, 400);
		assert.equal(early.body.error.code, 'error.ws.client_need_inactive');

		// Creating/updating client_facets syncs party_roles.status and vice versa.
		const facetId = uuid();
		assert.equal(
			(
				await write([
					{
						op: 'PUT',
						table: 'client_facets',
						id: facetId,
						data: {
							party_id: client.id,
							status: 'active',
							ahv_number: '',
							insurance_number: '',
							billing_mode: null,
							care_level: '',
							klv_note: '',
							region: '',
						},
					},
				])
			).status,
			200,
		);
		const roleAfterFacet = await api.owner
			.selectFrom('party_roles')
			.select('status')
			.where('id', '=', role)
			.executeTakeFirstOrThrow();
		assert.equal(roleAfterFacet.status, 'active');
		assert.equal((await write([need(client.id)])).status, 200);

		assert.equal(
			(await write([{ op: 'PATCH', table: 'party_roles', id: role, data: { status: 'hospital' } }])).status,
			200,
		);
		const facetAfterRole = await api.owner
			.selectFrom('client_facets')
			.select('status')
			.where('id', '=', facetId)
			.executeTakeFirstOrThrow();
		assert.equal(facetAfterRole.status, 'hospital');
		const away = await write([visit(client.id)]);
		assert.equal(away.status, 400);
		assert.equal(away.body.error.code, 'error.ws.client_not_plannable');

		// Switching an existing general appointment to spitex, or extending an existing need, is also checked.
		const general = visit(client.id);
		general.data.kind = 'meeting';
		assert.equal((await write([general])).status, 200);
		const switched = await write([{ op: 'PATCH', table: 'appointments', id: general.id, data: { kind: 'spitex' } }]);
		assert.equal(switched.status, 400);
		assert.equal(switched.body.error.code, 'error.ws.client_not_plannable');

		// Only the status changes in place, and only to a known one.
		const unknown = await write([{ op: 'PATCH', table: 'party_roles', id: role, data: { status: 'Kur' } }]);
		assert.equal(unknown.status, 400);
		const moved = await write([{ op: 'PATCH', table: 'party_roles', id: role, data: { role: 'patient' } }]);
		assert.equal(moved.status, 403);
		const deletedPatch = await write([{ op: 'PATCH', table: 'party_roles', id: uuid(), data: { status: 'active' } }]);
		assert.equal(deletedPatch.status, 200);
		const reassigned = await write([
			{ op: 'DELETE', table: 'party_roles', id: role },
			{ op: 'PUT', table: 'party_roles', id: uuid(), data: { party_id: client.id, role: 'client', status: null } },
		]);
		assert.equal(reassigned.status, 200, JSON.stringify(reassigned.body));
		const stillAway = await write([visit(client.id)]);
		assert.equal(stillAway.status, 400);
		assert.equal(stillAway.body.error.code, 'error.ws.client_not_plannable');
	});

	it('lets only who plans Spitex change the status', async () => {
		const office = await api.member(admin, 'status-office@example.ch', ['contacts.read', 'contacts.write']);
		const client = personPartyOps({ email: 'status2@example.ch' });
		const role = uuid();
		await write([
			...client.ops,
			{ op: 'PUT', table: 'party_roles', id: role, data: { party_id: client.id, role: 'client', status: 'active' } },
		]);
		const refused = await write(
			[{ op: 'PATCH', table: 'party_roles', id: role, data: { status: 'ended' } }],
			office.token,
		);
		assert.equal(refused.status, 403);
	});
});
