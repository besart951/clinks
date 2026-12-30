import { describe, expect, it } from 'vitest';
import { localTableNames } from '@clinks/sync-schema/tables';
import { loadPartyView } from '../src/lib/data/parties/directory.ts';
import { clientStatusOf } from '../src/lib/features/contacts/contact-roles.ts';
import { writeClientFacet } from '../src/lib/data/parties/facets.ts';
import { createParty, updateParty } from '../src/lib/data/parties/edit.ts';
import { emptyPartyForm, partyFormOf } from '../src/lib/data/parties/form.ts';
import { createWorkspaceApi } from '../src/lib/data/workspace-api.ts';
import { syncedWorkspaceTables } from '../src/lib/sync/synced-workspace-tables.ts';
import { localize, setup } from './support/demo.ts';
import { syncedStore } from './support/synced-store.ts';

function fixture(mode: 'demo' | 'sqlite') {
	const env = setup();
	env.as('besi@stille.ch', 'Stille Physio');
	const { context, db } = env;
	const store = syncedStore(localTableNames);
	const api = mode === 'demo' ? env.api : createWorkspaceApi(syncedWorkspaceTables(store, context, db), context);
	const session = { can: context.can, hasModule: context.booked };
	const read = (id: Parameters<typeof loadPartyView>[1]) => loadPartyView({ api, session }, id);
	return { api, db, read, store, storage: env.storage, context };
}

const form = () => ({ ...emptyPartyForm(), firstName: 'Anna', lastName: 'Test', phone: '079 123 45 67' });

describe.each(['demo', 'sqlite'] as const)('contact save in %s', (mode) => {
	it('keeps a hospital stay when a client role is reassigned to an existing file', async () => {
		const { api, db, read } = fixture(mode);
		const row = await createParty(api, form(), localize);
		db.table('tenants')
			.find((tenant) => tenant.id === row.tenantId)!
			.enabledModules.push('spitex');
		const role = await api.partyRoles.create({ partyId: row.id, role: 'client', status: 'active' });
		const facet = await writeClientFacet(api, row.id, { status: 'hospital' });
		await api.partyRoles.remove(role.id);
		const withoutRole = await read(row.id);
		expect(withoutRole.aggregate.roles).toHaveLength(0);
		await updateParty(api, withoutRole, partyFormOf(withoutRole), localize, { add: ['client'], remove: [] });
		const reassigned = await read(row.id);
		expect(await api.clientFacets.get(facet.id)).toEqual(facet);
		expect(clientStatusOf(reassigned)).toBe('hospital');
	});
	it('leaves the profile and audit untouched if an edited number is stale', async () => {
		const { api, read } = fixture(mode);
		const row = await createParty(api, form(), localize);
		const original = await read(row.id);
		const point = original.aggregate.contactPoints[0];
		await api.partyContactPoints.update(point.id, point.revision, { value: '079 123 45 68' });
		const desired = { ...partyFormOf(original), firstName: 'New', notes: 'Hello', phone: '079 123 45 69' };
		await expect(updateParty(api, original, desired, localize)).rejects.toMatchObject({ code: 'conflict' });
		expect((await read(row.id)).name).toBe('Anna Test');
		expect((await api.parties.get(row.id)).notes).toBe('');
		expect((await api.partyContactPoints.get(point.id)).value).toBe('079 123 45 68');
	});
	it('refuses to clear a number changed in the meantime', async () => {
		const { api, read } = fixture(mode);
		const row = await createParty(api, form(), localize);
		const original = await read(row.id);
		const point = original.aggregate.contactPoints[0];
		await api.partyContactPoints.update(point.id, point.revision, { value: '079 123 45 68' });
		await expect(updateParty(api, original, { ...partyFormOf(original), phone: '' }, localize)).rejects.toMatchObject({
			code: 'conflict',
		});
		expect((await api.partyContactPoints.get(point.id)).value).toBe('079 123 45 68');
	});
});

it('rolls back the contact if SQLite fails while creating its profile', async () => {
	const { api, store } = fixture('sqlite');
	let issued = 0;
	store.onExecute(() => {
		if (++issued === 2) throw new Error('write failed');
	});
	await expect(createParty(api, form(), localize)).rejects.toThrow('write failed');
	expect(await api.parties.list()).toEqual([]);
	expect(await api.partyPeople.list()).toEqual([]);
});

for (const mode of ['demo', 'sqlite'] as const) {
	it('saves the selected role before its label in ' + mode, async () => {
		const { api, read } = fixture(mode);
		const group = await api.labelGroups.create({
			name: 'Therapie',
			role: 'patient',
			position: 1,
			multiple: true,
			archived: false,
		});
		const label = await api.labels.create({
			groupId: group.id,
			name: 'Bewegung',
			color: 'green',
			position: 1,
			role: 'patient',
			archived: false,
		});
		const saved = await createParty(api, { ...form(), labels: [label.id] }, localize, { add: ['patient'], remove: [] });
		const original = await read(saved.id);
		expect(original.aggregate.roles.map((entry) => entry.role)).toEqual(['patient']);
		expect(original.party.labels).toEqual([label.id]);
		const next = await updateParty(
			api,
			original,
			{ ...partyFormOf(original), firstName: 'Mia', labels: [], notes: 'Gruss' },
			localize,
			{ add: [], remove: original.aggregate.roles },
		);
		expect(next).toMatchObject({ displayName: 'Mia Test', labels: [], notes: 'Gruss', revision: saved.revision + 1 });
		expect((await read(saved.id)).aggregate.roles).toEqual([]);
	});
}

it('rolls back all entries if the right to grant the role expires during the transaction', async () => {
	const { api, store, context } = fixture('sqlite');
	const can = context.can;
	let lostAccess = false;
	context.can = (p) => (p === 'physio.write' && lostAccess ? false : can(p));
	store.onExecute(() => {
		lostAccess = true;
	});
	await expect(createParty(api, form(), localize, { add: ['patient'], remove: [] })).rejects.toMatchObject({
		code: 'forbidden',
	});
	expect(lostAccess).toBe(true);
	expect(await api.parties.list()).toEqual([]);
	expect(await api.partyPeople.list()).toEqual([]);
	expect(await api.partyRoles.list()).toEqual([]);
});

it('restores the demo tables and audit if storage fills up during contact creation', async () => {
	const { api, storage } = fixture('demo');
	const before = await api.parties.list();
	const audit = await api.audit.list();
	storage.limit = 1;
	await expect(createParty(api, form(), localize, { add: ['patient'], remove: [] })).rejects.toMatchObject({
		code: 'storage_full',
	});
	expect(await api.parties.list()).toEqual(before);
	expect(await api.audit.list()).toEqual(audit);
});
