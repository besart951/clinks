import assert from 'node:assert/strict';
import { inScope } from '@clinks/db/scope';
import { contactLinkKinds } from '@clinks/domain/contact-links';
import { contactRoles } from '@clinks/domain/contact-roles';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { uuid } from '../../src/crypto.ts';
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
	const id = uuid();
	const data = {
		kind: 'person',
		first_name: 'Rosa',
		last_name: lastName,
		company_name: '',
		email: '',
		phone: '032 555 00 00',
		address: JSON.stringify({ street: '', houseNumber: '', zip: '', city: '' }),
		birth_date: null,
		labels: '[]',
		notes: '',
		archived: 0,
	};
	assert.equal((await write(admin.token, [{ op: 'PUT', table: 'contacts', id, data }])).status, 200);
	return id;
}

async function userId(email: string) {
	return (await api.owner.selectFrom('users').select('id').where('email', '=', email).executeTakeFirstOrThrow()).id;
}

/** The links a user sees under row-level security, by kind. */
function kindsSeenBy(user: string) {
	return inScope(api.db, { tenantId: admin.tenantId, userId: user }, async (tx) =>
		(await tx.selectFrom('contact_links').select('kind').orderBy('kind').execute()).map((row) => row.kind),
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

describe('contact links', () => {
	it('keep the database checks in step with the domain', async () => {
		assert.deepEqual(await checked('contact_links', 'kind'), [...contactLinkKinds].sort());
		assert.deepEqual(await checked('contact_links', 'role'), [...contactRoles].sort());
	});

	let patient: string;
	let doctor: string;
	let daughter: string;

	it('link two contacts of the workspace, once per kind', async () => {
		[patient, doctor, daughter] = [await person('Patientin'), await person('Hausärztin'), await person('Tochter')];
		const gp = { contact_id: patient, linked_id: doctor, kind: 'gp', role: 'patient', note: '' };
		assert.equal((await write(admin.token, [{ op: 'PUT', table: 'contact_links', id: uuid(), data: gp }])).status, 200);
		const relative = { contact_id: patient, linked_id: daughter, kind: 'relative', role: null, note: 'Tochter' };
		assert.equal(
			(await write(admin.token, [{ op: 'PUT', table: 'contact_links', id: uuid(), data: relative }])).status,
			200,
		);
		const again = await write(admin.token, [{ op: 'PUT', table: 'contact_links', id: uuid(), data: gp }]);
		assert.equal(again.status, 409, 'the same link twice');
		const self = { ...relative, linked_id: patient };
		assert.equal(
			(await write(admin.token, [{ op: 'PUT', table: 'contact_links', id: uuid(), data: self }])).status,
			400,
		);
		const unknown = { ...relative, kind: 'Nachbar' };
		assert.equal(
			(await write(admin.token, [{ op: 'PUT', table: 'contact_links', id: uuid(), data: unknown }])).status,
			400,
		);
	});

	it('show and change a link made for a role only with that role’s rights', async () => {
		const office = await api.member(admin, 'links-office@example.ch', ['contacts.read', 'contacts.write']);
		assert.deepEqual(await kindsSeenBy(await userId('links-office@example.ch')), ['relative']);
		assert.deepEqual(await kindsSeenBy(await userId('links-admin@example.ch')), ['gp', 'relative']);
		const gp = { contact_id: daughter, linked_id: doctor, kind: 'gp', role: 'patient', note: '' };
		assert.equal(
			(await write(office.token, [{ op: 'PUT', table: 'contact_links', id: uuid(), data: gp }])).status,
			403,
		);
		const plain = { ...gp, role: null };
		assert.equal(
			(await write(office.token, [{ op: 'PUT', table: 'contact_links', id: uuid(), data: plain }])).status,
			200,
		);
	});
});
