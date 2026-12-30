import assert from 'node:assert/strict';
import { inScope } from '@clinks/db/scope';
import { labelColors } from '@clinks/domain/contact-labels';
import { partyRoles } from '@clinks/domain/party-roles';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { uuid } from '../../src/crypto.ts';
import { personPartyOps } from './fixtures.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
let admin: Awaited<ReturnType<Api['administrator']>>;
let adminId: string;

beforeAll(async () => {
	api = await startApi();
	admin = await api.administrator('labels-admin@example.ch', 'Merkmale AG');
	adminId = (
		await api.owner
			.selectFrom('users')
			.select('id')
			.where('email', '=', 'labels-admin@example.ch')
			.executeTakeFirstOrThrow()
	).id;
});

afterAll(async () => {
	await api?.stop();
});

function write(token: string, ops: unknown[]) {
	return api.client().call('POST', '/sync/write', { token, body: { ops } });
}

/** The label groups a user sees under row-level security, by name. */
function groupsSeenBy(userId: string) {
	return inScope(api.db, { tenantId: admin.tenantId, userId }, (tx) =>
		tx.selectFrom('contact_label_groups').select(['id', 'name', 'role']).orderBy('position').execute(),
	);
}

async function option(group: string, name: string) {
	return (
		await api.owner
			.selectFrom('contact_labels as l')
			.innerJoin('contact_label_groups as g', 'g.id', 'l.groupId')
			.select('l.id')
			.where('g.tenantId', '=', admin.tenantId)
			.where('g.name', '=', group)
			.where('l.name', '=', name)
			.executeTakeFirstOrThrow()
	).id;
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

describe('contact labels', () => {
	it('keep the database checks in step with the domain', async () => {
		assert.deepEqual(await checked('contact_labels', 'color'), [...labelColors].sort());
		assert.deepEqual(await checked('contact_label_groups', 'role'), [...partyRoles].sort());
	});

	it('start with the suggestions of the industry and booked modules', async () => {
		const names = (await groupsSeenBy(adminId)).map((group) => group.name);
		assert.deepEqual(names, ['Zuweisung durch', 'Schwerpunkt', 'Etiketten']);
	});

	it('show a group bound to a role only to who sees the role', async () => {
		await api.member(admin, 'labels-office@example.ch', ['contacts.read', 'contacts.write']);
		const office = (
			await api.owner
				.selectFrom('users')
				.select('id')
				.where('email', '=', 'labels-office@example.ch')
				.executeTakeFirstOrThrow()
		).id;
		assert.deepEqual(
			(await groupsSeenBy(office)).map((group) => group.name),
			['Etiketten'],
		);
	});

	it('commits a contact, profile, role and role-bound choice together or rolls back all four', async () => {
		const { id, ops } = personPartyOps({ firstName: 'Lena', lastName: 'Neuhaus', email: '' });
		const spital = await option('Zuweisung durch', 'Spital');
		const arzt = await option('Zuweisung durch', 'Hausarzt');
		const role = uuid();
		const save = (labels: string[]) =>
			write(admin.token, [
				...ops,
				{ op: 'PUT', table: 'party_roles', id: role, data: { party_id: id, role: 'patient', status: null } },
				{ op: 'PATCH', table: 'parties', id, data: { labels: JSON.stringify(labels) } },
			]);
		const fetchContact = () =>
			inScope(api.db, { tenantId: admin.tenantId, userId: adminId }, async (tx) => {
				const party = await tx
					.selectFrom('parties')
					.select(['labels', 'displayName'])
					.where('id', '=', id)
					.executeTakeFirst();
				const person = await tx
					.selectFrom('party_people')
					.select('lastName')
					.where('partyId', '=', id)
					.executeTakeFirst();
				const patient = await tx.selectFrom('party_roles').select('role').where('id', '=', role).executeTakeFirst();
				return { party, person, patient };
			});
		const invalid = await save([arzt, spital]);
		assert.equal(invalid.status, 400, JSON.stringify(invalid.body));
		assert.deepEqual(await fetchContact(), { party: undefined, person: undefined, patient: undefined });
		const saved = await save([spital]);
		assert.equal(saved.status, 200, JSON.stringify(saved.body));
		assert.deepEqual(await fetchContact(), {
			party: { labels: [spital], displayName: 'Lena Neuhaus' },
			person: { lastName: 'Neuhaus' },
			patient: { role: 'patient' },
		});
	});

	it('take only options of the catalog: one per single-choice group, role-bound only with the role', async () => {
		const [hausarzt, spital, sport] = [
			await option('Zuweisung durch', 'Hausarzt'),
			await option('Zuweisung durch', 'Spital'),
			await option('Schwerpunkt', 'Sport'),
		];
		const id = uuid();
		const bad = personPartyOps({ id, firstName: 'Rosa', lastName: 'Merkmal', email: '', labels: [sport] });
		const without = await write(admin.token, bad.ops);
		assert.equal(without.status, 400, JSON.stringify(without.body));
		const empty = personPartyOps({ id, firstName: 'Rosa', lastName: 'Merkmal', email: '' });
		assert.equal((await write(admin.token, empty.ops)).status, 200);
		await write(admin.token, [
			{ op: 'PUT', table: 'party_roles', id: uuid(), data: { party_id: id, role: 'patient' } },
		]);
		const both = await write(admin.token, [
			{ op: 'PATCH', table: 'parties', id, data: { labels: JSON.stringify([hausarzt, spital]) } },
		]);
		assert.equal(both.status, 400, JSON.stringify(both.body));
		const typo = await write(admin.token, [
			{ op: 'PATCH', table: 'parties', id, data: { labels: JSON.stringify([uuid()]) } },
		]);
		assert.equal(typo.status, 400);
		const fine = await write(admin.token, [
			{ op: 'PATCH', table: 'parties', id, data: { labels: JSON.stringify([hausarzt, sport]) } },
		]);
		assert.equal(fine.status, 200, JSON.stringify(fine.body));
		const insertedFirst = await write(admin.token, [
			{ op: 'PATCH', table: 'parties', id, data: { labels: JSON.stringify([spital, hausarzt, sport]) } },
		]);
		assert.equal(insertedFirst.status, 400);
		const saved = await inScope(api.db, { tenantId: admin.tenantId, userId: adminId }, (tx) =>
			tx.selectFrom('parties').select('labels').where('id', '=', id).executeTakeFirstOrThrow(),
		);
		assert.deepEqual(saved.labels, [hausarzt, sport]);
	});

	it('let only who manages labels change the catalog, and only for roles they see (403 not 500)', async () => {
		const office = await api.member(admin, 'labels-writer@example.ch', ['contacts.read', 'contacts.write']);
		const group = { name: 'Region', multiple: 0, role: null, position: 9, archived: 0 };
		const refused = await write(office.token, [{ op: 'PUT', table: 'contact_label_groups', id: uuid(), data: group }]);
		assert.equal(refused.status, 403);
		const desk = await api.member(admin, 'labels-desk@example.ch', [
			'contacts.read',
			'contacts.write',
			'contacts.labels.manage',
			'mail.read',
			'mail.write',
		]);
		const patientGroup = { name: 'Physio geheim', multiple: 0, role: 'patient', position: 10, archived: 0 };
		assert.equal(
			(await write(desk.token, [{ op: 'PUT', table: 'contact_label_groups', id: uuid(), data: patientGroup }])).status,
			403,
		);
		const created = await write(admin.token, [{ op: 'PUT', table: 'contact_label_groups', id: uuid(), data: group }]);
		assert.equal(created.status, 200, JSON.stringify(created.body));

		// Campaigns never target health-role labels.
		const sport = await option('Schwerpunkt', 'Sport');
		const campaign = await write(admin.token, [
			{
				op: 'PUT',
				table: 'campaigns',
				id: uuid(),
				data: {
					name: 'Test',
					subject: 'S',
					preview_text: '',
					body: 'B',
					audience_labels: JSON.stringify([sport]),
				},
			},
		]);
		assert.equal(campaign.status, 400);
		assert.equal(campaign.body.error.code, 'error.validation');
		assert.ok(campaign.body.error.fields.audienceLabels);
	});
});
