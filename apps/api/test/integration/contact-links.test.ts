import assert from 'node:assert/strict';
import { inScope } from '@clinks/db/scope';
import { clientStatuses } from '@clinks/domain/client-status';
import { partyKinds } from '@clinks/domain/party';
import { addressContexts } from '@clinks/domain/party-addresses';
import { contactPointChannels, contactPointContexts } from '@clinks/domain/party-contact-points';
import { billingModes } from '@clinks/domain/party-facets';
import { partyLinkKinds } from '@clinks/domain/party-links';
import { partyRoles } from '@clinks/domain/party-roles';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { uuid } from '../../src/crypto.ts';
import { personPartyOps } from './fixtures.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
let admin: Awaited<ReturnType<Api['administrator']>>;

beforeAll(async () => {
	api = await startApi();
	admin = await api.administrator('links-admin@example.ch', 'Beziehungen Praxis');
});

afterAll(async () => {
	await api?.stop();
});

function write(token: string, ops: unknown[]) {
	return api.client().call('POST', '/sync/write', { token, body: { ops } });
}

async function person(lastName: string) {
	const { id, ops } = personPartyOps({
		firstName: 'Rosa',
		lastName,
		email: '',
		phone: '032 555 00 00',
		address: { street: '', houseNumber: '', zip: '', city: '' },
	});
	assert.equal((await write(admin.token, ops)).status, 200);
	return id;
}

async function userId(email: string) {
	return (await api.owner.selectFrom('users').select('id').where('email', '=', email).executeTakeFirstOrThrow()).id;
}

/** The links a user sees under row-level security, by kind. */
function kindsSeenBy(user: string) {
	return inScope(api.db, { tenantId: admin.tenantId, userId: user }, async (tx) =>
		(await tx.selectFrom('party_links').select('kind').orderBy('kind').execute()).map((row) => row.kind),
	);
}

/** The values a CHECK constraint on `table` allows for `column`, sorted. */
async function checked(table: string, column: string) {
	const { rows } = await sql<{ definition: string }>`
		SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
		WHERE conrelid = ${table}::regclass AND contype = 'c'`.execute(api.owner);
	const definition = rows
		.map((row) => row.definition)
		.find((text) => text.includes(`(${column} = ANY`) || text.includes(`${column} = ANY`))!;
	return [...definition.matchAll(/'(\w+)'/g)].map((match) => match[1]).sort();
}

describe('party links and schema checks', () => {
	it('keep all party-role database CHECK constraints in step with the domain', async () => {
		assert.deepEqual(await checked('parties', 'kind'), [...partyKinds].sort());
		assert.deepEqual(await checked('party_contact_points', 'channel'), [...contactPointChannels].sort());
		assert.deepEqual(await checked('party_contact_points', 'context'), [...contactPointContexts].sort());
		assert.deepEqual(await checked('party_addresses', 'context'), [...addressContexts].sort());
		assert.deepEqual(await checked('client_facets', 'status'), [...clientStatuses].sort());
		assert.deepEqual(await checked('client_facets', 'billing_mode'), [...billingModes].sort());
		assert.deepEqual(await checked('patient_facets', 'billing_mode'), [...billingModes].sort());
		assert.deepEqual(await checked('finance_facets', 'billing_mode'), [...billingModes].sort());
		assert.deepEqual(await checked('party_links', 'kind'), [...partyLinkKinds].sort());
		assert.deepEqual(await checked('party_links', 'role'), [...partyRoles].sort());
	});

	let patient: string;
	let doctor: string;
	let daughter: string;

	it('link two parties of the workspace, once per kind', async () => {
		[patient, doctor, daughter] = [await person('Patientin'), await person('Hausärztin'), await person('Tochter')];
		const gp = { party_id: patient, linked_party_id: doctor, kind: 'gp', role: 'patient', note: '' };
		assert.equal((await write(admin.token, [{ op: 'PUT', table: 'party_links', id: uuid(), data: gp }])).status, 200);
		const relative = { party_id: patient, linked_party_id: daughter, kind: 'relative', role: null, note: 'Tochter' };
		assert.equal(
			(await write(admin.token, [{ op: 'PUT', table: 'party_links', id: uuid(), data: relative }])).status,
			200,
		);
		const again = await write(admin.token, [{ op: 'PUT', table: 'party_links', id: uuid(), data: gp }]);
		assert.equal(again.status, 409, 'the same link twice');
		const self = { ...relative, linked_party_id: patient };
		assert.equal(
			(await write(admin.token, [{ op: 'PUT', table: 'party_links', id: uuid(), data: self }])).status,
			400,
		);
		const unknown = { ...relative, kind: 'Nachbar' };
		assert.equal(
			(await write(admin.token, [{ op: 'PUT', table: 'party_links', id: uuid(), data: unknown }])).status,
			400,
		);
	});

	it('show and change a link made for a role only with that role’s rights', async () => {
		const office = await api.member(admin, 'links-office@example.ch', ['contacts.read', 'contacts.write']);
		assert.deepEqual(await kindsSeenBy(await userId('links-office@example.ch')), ['relative']);
		assert.deepEqual(await kindsSeenBy(await userId('links-admin@example.ch')), ['gp', 'relative']);
		const gp = { party_id: daughter, linked_party_id: doctor, kind: 'gp', role: 'patient', note: '' };
		assert.equal(
			(await write(office.token, [{ op: 'PUT', table: 'party_links', id: uuid(), data: gp }])).status,
			403,
		);
		const plain = { ...gp, role: null };
		assert.equal(
			(await write(office.token, [{ op: 'PUT', table: 'party_links', id: uuid(), data: plain }])).status,
			200,
		);
	});
});
