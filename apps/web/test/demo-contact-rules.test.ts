import { it, expect } from 'vitest';
import { writeClientFacet } from '../src/lib/data/parties/facets.ts';
import { localize, setup } from './support/demo.ts';
import { createParty } from '../src/lib/data/parties/edit.ts';
import { addressDraft, contactPointDraft, emptyPartyForm } from '../src/lib/data/parties/form.ts';

async function fixture() {
	const { api, db, as } = setup();
	as('besi@stille.ch', 'Stille Physio');
	const person = await createParty(api, { ...emptyPartyForm(), firstName: 'Lea', lastName: 'Test' }, localize);
	const group = await api.labelGroups.create({
		name: 'Zuweisung',
		multiple: false,
		role: 'patient',
		position: 100,
		archived: false,
	});
	const add = (name: string) =>
		api.labels.create({ name, groupId: group.id, role: group.role, position: 0, archived: false, color: 'green' });
	const first = await add('Hausarzt');
	const second = await add('Spital');
	return { person, first, second, api, db };
}

it('enforces the role of a contact label, including directly submitted ids', async () => {
	const { api, person, first } = await fixture();
	await expect(api.parties.update(person.id, person.revision, { labels: [first.id] })).rejects.toMatchObject({
		code: 'validation',
		fields: { labels: localize('error.ws.label_role') },
	});
	expect((await api.parties.get(person.id)).labels).toEqual([]);
});

it('rejects a second choice before the original value and keeps the previous revision', async () => {
	const { api, person, first, second } = await fixture();
	await api.partyRoles.create({ partyId: person.id, role: 'patient', status: null });
	const saved = await api.parties.update(person.id, person.revision, { labels: [first.id] });
	await expect(api.parties.update(person.id, saved.revision, { labels: [second.id, first.id] })).rejects.toMatchObject({
		code: 'validation',
		fields: { labels: localize('error.ws.label_single') },
	});
	expect(await api.parties.get(person.id)).toEqual(saved);
});

it('prevents using a health label for the audience of a new campaign', async () => {
	const { api, first } = await fixture();
	await expect(
		api.campaigns.create({
			name: 'Test',
			subject: 'Gruss',
			previewText: '',
			body: 'Text',
			audienceLabels: [first.id],
			status: 'draft',
			scheduledAt: null,
			sentAt: null,
			approvedBy: null,
			submittedBy: null,
			stats: { recipients: 0, sent: 0, bounced: 0, unsubscribes: 0 },
		}),
	).rejects.toMatchObject({
		code: 'validation',
		fields: { audienceLabels: localize('error.ws.label_role') },
	});
});

it('invalidates old revisions only for the previous main entry in this scope', async () => {
	const { api, person } = await fixture();
	const draft = addressDraft(person, { street: 'Weg', houseNumber: '1', zip: '8000', city: 'Zürich' });
	const old = await api.partyAddresses.create(draft);
	const other = await api.partyAddresses.create({ ...draft, context: 'billing' });
	const point = await api.partyContactPoints.create(contactPointDraft(person, 'email', 'a@example.ch'));
	await api.partyAddresses.create({ ...draft, houseNumber: '2' });
	await api.partyContactPoints.create(contactPointDraft(person, 'email', 'b@example.ch'));
	expect(await api.partyAddresses.get(old.id)).toMatchObject({ isPrimary: false, revision: old.revision + 1 });
	expect(await api.partyContactPoints.get(point.id)).toMatchObject({ isPrimary: false, revision: point.revision + 1 });
	expect(await api.partyAddresses.get(other.id)).toEqual(other);
	await expect(api.partyAddresses.update(old.id, old.revision, { city: 'Bern' })).rejects.toMatchObject({
		code: 'conflict',
	});
});

it('increments the party revision only when its profile changes the displayed name', async () => {
	const { api, person } = await fixture();
	const profile = await api.partyPeople.get(person.id);
	const edit = await api.partyPeople.update(profile.id, profile.revision, { birthday: '2000-01-20' });
	expect(await api.parties.get(person.id)).toEqual(person);
	const renamed = await api.partyPeople.update(edit.id, edit.revision, { lastName: 'Muster' });
	expect(await api.parties.get(person.id)).toMatchObject({
		displayName: 'Lea Muster',
		revision: person.revision + 1,
		updatedAt: renamed.updatedAt,
	});
	await expect(api.parties.update(person.id, person.revision, { notes: 'Old' })).rejects.toMatchObject({
		code: 'conflict',
	});
});
it('changes a client status in either direction and invalidates only the changed counterpart', async () => {
	const { api, person, db } = await fixture();
	db.table('tenants')
		.find((tenant) => tenant.id === person.tenantId)!
		.enabledModules.push('spitex');
	const role = await api.partyRoles.create({ partyId: person.id, role: 'client', status: 'active' });
	const facet = await writeClientFacet(api, person.id, { region: 'Nord' });
	expect(await api.partyRoles.get(role.id)).toEqual(role);
	const paused = await api.clientFacets.update(facet.id, facet.revision, { status: 'paused' });
	const current = await api.partyRoles.get(role.id);
	expect(current).toMatchObject({ status: 'paused', revision: role.revision + 1, updatedAt: paused.updatedAt });
	const ended = await api.partyRoles.update(current.id, current.revision, { status: 'ended' });
	expect(await api.clientFacets.get(facet.id)).toMatchObject({
		status: 'ended',
		revision: paused.revision + 1,
		updatedAt: ended.updatedAt,
	});
	const inherited = await api.partyRoles.update(ended.id, ended.revision, { status: null });
	expect(inherited).toMatchObject({ status: 'ended', revision: ended.revision + 2 });
});

it('disallows changing the identity or status of a non-client role', async () => {
	const { api, person } = await fixture();
	const role = await api.partyRoles.create({ partyId: person.id, role: 'patient', status: null });
	for (const patch of [{ role: 'payer' }, { status: null }] as const) {
		await expect(api.partyRoles.update(role.id, role.revision, patch)).rejects.toMatchObject({ code: 'forbidden' });
	}
	expect(await api.partyRoles.get(role.id)).toEqual(role);
});

it('removing a label group removes only its own options', async () => {
	const { api, first, second } = await fixture();
	const others = (await api.labels.list()).filter((row) => row.groupId !== first.groupId);
	expect(others.length).toBeGreaterThan(0);
	await api.labelGroups.remove(first.groupId);
	expect(await api.labels.list()).toEqual(others);
	await expect(api.labels.get(second.id)).rejects.toMatchObject({ code: 'not_found' });
});
