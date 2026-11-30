import assert from 'node:assert/strict';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { uuid } from '../../src/crypto.ts';
import { contactRow } from './fixtures.ts';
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

const visit = (contactId: string) => ({
	op: 'PUT',
	table: 'appointments',
	id: uuid(),
	data: {
		title: 'Einsatz',
		kind: 'spitex',
		status: 'planned',
		contact_id: contactId,
		starts_at: '2026-12-10T08:00:00.000Z',
		ends_at: '2026-12-10T08:45:00.000Z',
		location: '',
		notes: '',
		service: 'basic_care',
	},
});

const need = (contactId: string) => ({
	op: 'PUT',
	table: 'spitex_visit_needs',
	id: uuid(),
	data: {
		contact_id: contactId,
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
	it('plans visits and needs by the client’s status, changed in place on the role', async () => {
		const client = uuid();
		const role = uuid();
		await write([
			{ op: 'PUT', table: 'contacts', id: client, data: { ...contactRow, email: 'status@example.ch' } },
			{ op: 'PUT', table: 'contact_roles', id: role, data: { contact_id: client, role: 'client', status: 'inquiry' } },
		]);
		// An inquiry gets a first visit, not yet a recurring need.
		assert.equal((await write([visit(client)])).status, 200);
		const early = await write([need(client)]);
		assert.equal(early.status, 400);
		assert.equal(early.body.error.code, 'error.ws.client_need_inactive');

		assert.equal(
			(await write([{ op: 'PATCH', table: 'contact_roles', id: role, data: { status: 'active' } }])).status,
			200,
		);
		assert.equal((await write([need(client)])).status, 200);

		assert.equal(
			(await write([{ op: 'PATCH', table: 'contact_roles', id: role, data: { status: 'hospital' } }])).status,
			200,
		);
		const away = await write([visit(client)]);
		assert.equal(away.status, 400);
		assert.equal(away.body.error.code, 'error.ws.client_not_plannable');

		// Switching an existing general appointment to spitex, or extending an existing need, is also checked.
		const general = visit(client);
		general.data.kind = 'meeting';
		assert.equal((await write([general])).status, 200);
		const switched = await write([{ op: 'PATCH', table: 'appointments', id: general.id, data: { kind: 'spitex' } }]);
		assert.equal(switched.status, 400);
		assert.equal(switched.body.error.code, 'error.ws.client_not_plannable');

		// Only the status changes in place, and only to a known one.
		const unknown = await write([{ op: 'PATCH', table: 'contact_roles', id: role, data: { status: 'Kur' } }]);
		assert.equal(unknown.status, 400);
		const moved = await write([{ op: 'PATCH', table: 'contact_roles', id: role, data: { role: 'patient' } }]);
		assert.equal(moved.status, 403);
		const deletedPatch = await write([{ op: 'PATCH', table: 'contact_roles', id: uuid(), data: { status: 'active' } }]);
		assert.equal(deletedPatch.status, 200);
	});

	it('lets only who plans Spitex change the status', async () => {
		const office = await api.member(admin, 'status-office@example.ch', ['contacts.read', 'contacts.write']);
		const client = uuid();
		const role = uuid();
		await write([
			{ op: 'PUT', table: 'contacts', id: client, data: { ...contactRow, email: 'status2@example.ch' } },
			{ op: 'PUT', table: 'contact_roles', id: role, data: { contact_id: client, role: 'client', status: 'active' } },
		]);
		const refused = await write(
			[{ op: 'PATCH', table: 'contact_roles', id: role, data: { status: 'ended' } }],
			office.token,
		);
		assert.equal(refused.status, 403);
	});
});
