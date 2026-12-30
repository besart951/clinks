import type { PartyId } from '@clinks/domain/ids';
import assert from 'node:assert/strict';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/lib/data/api-error.ts';
import { buildPartyAggregateFromCache } from '../src/lib/data/parties/aggregate.ts';
import { toPartyView } from '../src/lib/data/parties/directory.ts';
import { createParty, updateParty, writeDecidedIdentity } from '../src/lib/data/parties/edit.ts';
import { writeClientFacet, writePatientFacet } from '../src/lib/data/parties/facets.ts';
import { emptyPartyForm, type PartyFormValue } from '../src/lib/data/parties/form.ts';
import { removeParty } from '../src/lib/data/parties/remove.ts';
import { demoRecords } from '../src/lib/demo/contracts/records.ts';
import { demoTemplates } from '../src/lib/demo/contracts/templates.ts';
import { duplicateKey } from '../src/lib/features/contacts/csv.ts';
import { saveContactFacet } from '../src/lib/features/contacts/party-facets.ts';
import { localize, setup } from './support/demo.ts';
describe('parties', () => {
	it('serializes the first patient and client facet edits', async () => {
		const { api, db, as } = setup();
		as('besi@stille.ch');
		const person = await createParty(api, { ...emptyPartyForm(), firstName: 'Facet', lastName: 'Test' }, localize);
		await api.partyRoles.create({ partyId: person.id, role: 'patient', status: null });
		db.table('tenants')
			.find((tenant) => tenant.id === person.tenantId)!
			.enabledModules.push('spitex');
		await api.partyRoles.create({ partyId: person.id, role: 'client', status: 'active' });
		await Promise.all([
			writePatientFacet(api, person.id, { referralNote: 'Note' }),
			writePatientFacet(api, person.id, { insuranceNumber: 'A' }),
			writeClientFacet(api, person.id, { region: 'Nord' }),
			writeClientFacet(api, person.id, { careLevel: '1' }),
		]);
		expect(db.table('patientFacets').filter((r) => r.partyId === person.id)).toMatchObject([
			{ referralNote: 'Note', insuranceNumber: 'A' },
		]);
		expect(db.table('clientFacets').filter((r) => r.partyId === person.id)).toMatchObject([
			{ region: 'Nord', careLevel: '1', status: 'active' },
		]);
	});
	it('routes successive and overlapping facet edits to one fresh record per role', async () => {
		const { api, db, as } = setup();
		as('besi@stille.ch');
		const person = await createParty(api, { ...emptyPartyForm(), firstName: 'Facet', lastName: 'Test' }, localize);
		for (const role of ['employee', 'payer', 'referrer'] as const)
			await api.partyRoles.create({ partyId: person.id, role, status: null });
		await Promise.all([
			saveContactFacet(api, person, 'employee', 'jobTitle', 'Therapeut'),
			saveContactFacet(api, person, 'employee', 'department', 'Therapie'),
			saveContactFacet(api, person, 'finance', 'paymentTermDays', '30'),
			saveContactFacet(api, person, 'referrer', 'institution', 'Praxis'),
		]);
		expect(db.table('employeeFacets').filter((r) => r.partyId === person.id)).toMatchObject([
			{ jobTitle: 'Therapeut', department: 'Therapie' },
		]);
		expect(db.table('financeFacets').filter((r) => r.partyId === person.id)).toMatchObject([{ paymentTermDays: 30 }]);
		expect(db.table('referrerFacets').filter((r) => r.partyId === person.id)).toMatchObject([
			{ institution: 'Praxis' },
		]);
		await saveContactFacet(api, person, 'finance', 'paymentTermDays', '');
		expect(db.table('financeFacets').find((r) => r.partyId === person.id)?.paymentTermDays).toBeNull();
	});
	let env: ReturnType<typeof setup>;
	const check = { grants: () => true, booked: () => true };
	const form = (changes: Partial<PartyFormValue> = {}): PartyFormValue => ({
		...emptyPartyForm('person'),
		firstName: 'Rosa',
		lastName: 'Neu',
		email: 'rosa@example.ch',
		phone: '+41 32 555 00 00',
		address: { street: 'Seeweg 4', houseNumber: '', zip: '2502', city: 'Biel' },
		...changes,
	});
	const view = (id: PartyId) => {
		const { tenantId } = env.db.table('parties').find((row) => row.id === id)!;
		return toPartyView(buildPartyAggregateFromCache(env.db, tenantId, id)!);
	};

	beforeEach(() => {
		env = setup();
		env.as('besi@stille.ch');
	});

	it('creates a party with its profile, contact points and address', async () => {
		const party = await createParty(env.api, form(), localize);
		const created = view(party.id);
		assert.equal(created.aggregate.identity.kind === 'person' && created.aggregate.identity.person.id, party.id);
		assert.equal(created.name, 'Rosa Neu');
		assert.equal(created.party.displayName, 'Rosa Neu');
		assert.equal(created.contactable.email, 'rosa@example.ch');
		assert.deepEqual(created.contactable.address, {
			country: 'CH',
			street: 'Seeweg',
			houseNumber: '4',
			zip: '2502',
			city: 'Biel',
		});
		assert.deepEqual(
			created.aggregate.contactPoints.map((point) => [point.channel, point.context, point.isPrimary]).sort(),
			[
				['email', 'private', true],
				['phone', 'private', true],
			],
		);
	});

	it('checks the whole form before the first write', async () => {
		const before = env.db.table('parties').length;
		await assert.rejects(
			createParty(env.api, form({ lastName: '', email: 'nope', address: { ...form().address, zip: 'x' } }), localize),
			(error: ApiError) =>
				error.code === 'validation' &&
				error.fields.lastName === '[error.ws.required]' &&
				error.fields.email === '[error.ws.invalid_email]' &&
				error.fields['address.zip'] === '[error.ws.invalid_zip]',
		);
		assert.equal(env.db.table('parties').length, before);
	});

	it('changes the shown entries and names the party after its profile', async () => {
		const party = await createParty(env.api, form(), localize);
		await updateParty(
			env.api,
			view(party.id),
			form({ lastName: 'Neu-Keller', email: 'r.neu@example.ch', phone: '' }),
			localize,
		);
		const updated = view(party.id);
		assert.equal(updated.party.displayName, 'Rosa Neu-Keller');
		assert.deepEqual(
			updated.aggregate.contactPoints.map((point) => point.value),
			['r.neu@example.ch'],
		);
	});

	it('removes a party with everything that belongs to it and puts it back', async () => {
		const party = await createParty(env.api, form(), localize);
		const org = await createParty(
			env.api,
			{ ...emptyPartyForm('organization'), organizationName: 'Test AG' },
			localize,
		);
		const job = await env.api.partyEmployments.create({
			personPartyId: party.id,
			organizationPartyId: org.id,
			roleTitle: '',
			department: '',
			startDate: null,
			endDate: null,
			isPrimary: true,
		});
		const scoped = await env.api.partyContactPoints.create({
			partyId: party.id,
			channel: 'phone',
			context: 'business',
			employmentId: job.id,
			value: '032 555 11 22',
			label: 'Direktwahl',
			isPrimary: true,
		});
		const restorePoint = env.api.partyContactPoints.restore.bind(env.api.partyContactPoints);
		env.api.partyContactPoints.restore = async (row) => {
			if (row.employmentId) assert.ok(env.db.table('partyEmployments').some((item) => item.id === row.employmentId));
			return restorePoint(row);
		};
		const parts = () =>
			(['partyPeople', 'partyContactPoints', 'partyAddresses'] as const).map(
				(table) => env.db.table(table).filter((row) => row.partyId === party.id).length,
			);
		assert.deepEqual(parts(), [1, 3, 1]);
		const restore = await removeParty(env.api, view(party.id), check);
		assert.equal(
			env.db.table('parties').some((row) => row.id === party.id),
			false,
		);
		assert.deepEqual(parts(), [0, 0, 0]);
		await restore();
		assert.deepEqual(parts(), [1, 3, 1]);
		assert.equal((await env.api.partyContactPoints.get(scoped.id)).employmentId, job.id);
		assert.equal(view(party.id).contactable.email, 'rosa@example.ch');
	});

	it('retains the clinical archive on deletion and preserves its issued content on merge', async () => {
		env.as('besi@stille.ch', 'Stille Physio');
		const kept = await createParty(env.api, form(), localize);
		const source = env.db
			.table('partyRoles')
			.find((row) => row.tenantId === kept.tenantId && row.role === 'patient')!.partyId;
		const records = demoRecords(env.contracts);
		const templates = demoTemplates(env.contracts, () => undefined);
		await templates.seed();
		const template = (await templates.list('physio')).find(
			(t) => t.starterKey === 'physio-treatment-v2' && t.locale === 'de-CH',
		)!;
		const version = (await templates.get(template.id)).version!;
		const { id } = await records.issue({
			templateId: template.id,
			terms: { 'booking.cancellationHours': '18' },
			partyId: source,
			requestId: crypto.randomUUID(),
			delivery: 'email',
			linkDocument: false,
			signers: version.signerRoles.map((role) => ({
				roleKey: role.key,
				signerName: 'Demo',
				signerEmail: 'demo@example.invalid',
			})),
		});
		const original = await records.get(id);
		await assert.rejects(
			env.api.parties.remove(source),
			(error: ApiError) => error.code === 'conflict' && error.serverCode === 'error.ws.patient_contracts_retained',
		);
		const originalWrite = env.storage.setItem.bind(env.storage);
		const write = vi.spyOn(env.storage, 'setItem').mockImplementation((key, value) => {
			if (key === 'clinks.demo.contracts.v1') throw new Error('QuotaExceededError');
			originalWrite(key, value);
		});
		await assert.rejects(env.partyMerge(kept.id, source), (error: ApiError) => error.code === 'storage_full');
		write.mockRestore();
		assert.equal((await records.get(id)).partyId, source);
		await env.partyMerge(kept.id, source);
		assert.deepEqual(env.contracts.scopesForParty(kept.tenantId, source), []);
		const merged = await records.get(id);
		assert.equal(merged.partyId, kept.id);
		assert.deepEqual(merged.documentJson, original.documentJson);
	});

	it('rejects conflicting employee accounts like the API and preserves practitioner identifiers on merge', async () => {
		const { api, db, partyMerge } = env;
		const people = await Promise.all(
			['Anna', 'Ann'].map((firstName) => createParty(api, form({ firstName }), localize)),
		);
		for (const [i, person] of people.entries()) {
			await api.partyRoles.create({ partyId: person.id, role: 'employee', status: null });
			await saveContactFacet(api, person, 'employee', 'jobTitle', 'Therapeut');
			db.table('employeeFacets').find((row) => row.partyId === person.id)!.userId = db.table('users')[i].id;
		}
		const [first, other] = people;
		const before = db.export().employeeFacets;
		await expect(partyMerge(first.id, other.id)).rejects.toMatchObject({
			code: 'conflict',
			serverCode: 'error.conflict',
		});
		expect(db.table('employeeFacets')).toEqual(before);
		const moved = db.table('employeeFacets').find((row) => row.partyId === other.id)!;
		Object.assign(moved, { userId: null, gln: '7601000000006', zsr: 'Z123456' });
		await partyMerge(first.id, other.id);
		expect(view(first.id).aggregate.facets.employee).toMatchObject({
			userId: db.table('users')[0].id,
			gln: moved.gln,
			zsr: moved.zsr,
		});
	});
	it('merges two parties and keeps what was decided, also a blank', async () => {
		const kept = await createParty(env.api, form({ firstName: '', phone: '032 111 11 11' }), localize);
		const other = await createParty(env.api, form({ firstName: 'Rosa', phone: '079 222 22 22' }), localize);
		await env.partyMerge(kept.id, other.id);
		assert.equal(view(kept.id).name, 'Rosa Neu', 'the merge fills the blank first name');
		await writeDecidedIdentity(env.api, kept, form({ firstName: '' }));
		const merged = view(kept.id);
		assert.equal(merged.name, 'Neu');
		assert.deepEqual(
			merged.aggregate.contactPoints
				.filter((point) => point.channel === 'phone')
				.map((point) => point.value)
				.sort(),
			['032 111 11 11', '079 222 22 22'],
		);
		assert.equal(merged.contactable.phone, '032 111 11 11', "the kept party's number stays the main one");
		assert.equal(
			env.db.table('parties').some((row) => row.id === other.id),
			false,
		);
	});

	it('recognises duplicates by e-mail, or by name and place', async () => {
		const first = await createParty(env.api, form({ email: 'Rosa@Example.ch' }), localize);
		const second = await createParty(env.api, form({ firstName: 'R.' }), localize);
		const third = await createParty(env.api, form({ email: '' }), localize);
		const fourth = await createParty(env.api, form({ email: '', phone: '' }), localize);
		assert.equal(duplicateKey(view(first.id)), duplicateKey(view(second.id)));
		assert.equal(duplicateKey(view(third.id)), 'rosa neu biel');
		assert.equal(duplicateKey(view(third.id)), duplicateKey(view(fourth.id)));
	});

	it('keeps a party that invoices still name', async () => {
		const [invoice] = await env.api.invoices.list();
		await assert.rejects(
			removeParty(env.api, view(invoice.partyId), check),
			(error: ApiError) => error.code === 'conflict' && error.message === '[error.ws.party_in_use]',
		);
		assert.ok(view(invoice.partyId).aggregate.contactPoints.length > 0, 'nothing of it was removed');
	});
});
