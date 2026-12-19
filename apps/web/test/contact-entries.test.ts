import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'vitest';
import { moduleBooked, roleGrants } from '@clinks/domain/permissions';
import type { PartyId, TenantId, UserId } from '@clinks/domain/ids';
import type { PartyContactPoint } from '@clinks/domain/party-contact-points';
import { roleFor } from '../src/lib/data/account.ts';
import { mockDatabase, type StorageLike } from '../src/lib/data/database.ts';
import { buildPartyAggregateFromCache, toPartyView, type PartyView } from '../src/lib/data/parties.ts';
import { createParty, emptyPartyForm, type PartyFormValue } from '../src/lib/data/party-writes.ts';
import { createSeed } from '../src/lib/demo/seed.ts';
import type { RequestContext } from '../src/lib/data/repository.ts';
import { WorkspaceApi } from '../src/lib/data/workspace-api.ts';
import { DemoWorkspaceTables } from '../src/lib/demo/workspace-tables.ts';
import { addressRows, ContactAddressesModel } from '../src/lib/features/contacts/contact-addresses.ts';
import {
	contactPointHref,
	contactPointRows,
	ContactPointsModel,
	type ContactPointDraft,
} from '../src/lib/features/contacts/contact-points.ts';
import { EntryEditor, type EntryFields } from '../src/lib/features/contacts/entry-editor.svelte.ts';
import type { RunOptions, Workspace } from '../src/lib/workspace.svelte.ts';

const localize = (key: string) => `[${key}]`;

class MemoryStorage implements StorageLike {
	values = new Map<string, string>();
	getItem(key: string) {
		return this.values.get(key) ?? null;
	}
	setItem(key: string, value: string) {
		this.values.set(key, value);
	}
	removeItem(key: string) {
		this.values.delete(key);
	}
}

/** The demo backend signed in as the owner of Stille Physio, with the slice of the workspace the models use. */
function setup() {
	const db = mockDatabase({
		storage: new MemoryStorage(),
		seed: () => createSeed(new Date('2026-11-21T10:00:00Z')),
		conditions: () => ({ minLatency: 0, maxLatency: 0, failureRate: 0, offline: false }),
		localize,
		sleep: async () => undefined,
		random: () => 0.5,
	});
	const user = db.table('users').find((row) => row.email === 'besi@stille.ch')!;
	const membership = db.table('memberships').find((row) => row.userId === user.id)!;
	const caller = { userId: user.id as UserId, tenantId: membership.tenantId as TenantId };
	const context: RequestContext = {
		tenantId: () => caller.tenantId,
		actorId: () => caller.userId,
		can: (permission) => roleGrants(roleFor(db, caller.userId, caller.tenantId), permission),
		booked: (module) =>
			moduleBooked(
				db.table('tenants').find((row) => row.id === caller.tenantId)!,
				module,
			),
		localize,
	};
	const api = new WorkspaceApi(new DemoWorkspaceTables(db, context), context);
	/** The undo of every change that offered one, oldest first. */
	const undos: (() => Promise<unknown>)[] = [];
	async function run<T>(action: () => Promise<T>, options: RunOptions = {}): Promise<T | null> {
		try {
			const result = await action();
			if (options.undo) undos.push(options.undo);
			return result;
		} catch {
			return null;
		}
	}
	type Store = {
		get: (id: string) => Promise<{ revision: number }>;
		update: (id: string, revision: number, patch: object) => Promise<unknown>;
	};
	/** Like the workspace's: saves a patch and offers to put the previous values back. */
	function patch(store: Store, record: { id: string; revision: number; [field: string]: unknown }, changes: object) {
		const previous = Object.fromEntries(Object.keys(changes).map((key) => [key, record[key]]));
		return run(() => store.update(record.id, record.revision, changes), {
			undo: async () => store.update(record.id, (await store.get(record.id)).revision, previous),
		});
	}
	const workspace = { api, t: localize, run, patch } as unknown as Workspace;
	const view = (id: PartyId): PartyView => toPartyView(buildPartyAggregateFromCache(db, caller.tenantId, id)!);
	return { api, workspace, undos, view };
}

function form(overrides: Partial<PartyFormValue> = {}): PartyFormValue {
	return { ...emptyPartyForm('person'), firstName: 'Rosa', lastName: 'Neu', email: 'rosa@example.ch', ...overrides };
}

const summary = (points: readonly PartyContactPoint[]) =>
	points.map((point) => [point.value, point.context, point.isPrimary]).sort();

describe('contact points of a party', () => {
	let env: ReturnType<typeof setup>;
	let partyId: PartyId;
	let model: ContactPointsModel;

	async function add(draft: ContactPointDraft) {
		model.editor.add();
		model.editor.draft = draft;
		return model.editor.submit();
	}

	const pointOf = (value: string) => env.view(partyId).aggregate.contactPoints.find((point) => point.value === value)!;

	beforeEach(async () => {
		env = setup();
		partyId = (await createParty(env.api, form(), localize)).id;
		model = new ContactPointsModel(
			env.workspace,
			() => env.view(partyId),
			() => [],
		);
	});

	it('edits a single contact value without changing the context or primary flag', async () => {
		await add({ channel: 'email', context: 'billing', value: 'first@example.ch', label: 'Büro' });
		const point = pointOf('first@example.ch');
		assert.ok(model.valueError(point, 'falsch'));
		assert.equal(model.valueError(point, 'new@example.ch'), null);
		await model.saveValue(point, 'new@example.ch');
		const changed = pointOf('new@example.ch');
		assert.equal(changed.id, point.id);
		assert.equal(changed.context, 'billing');
		assert.equal(changed.label, 'Büro');
		assert.equal(changed.isPrimary, true);
	});

	it('starts a new entry as an e-mail in the context that fits the party', async () => {
		model.editor.add();
		assert.deepEqual(model.editor.draft, { channel: 'email', context: 'private', value: '' });
		const organization = await createParty(
			env.api,
			{ ...emptyPartyForm('organization'), organizationName: 'Praxis Linde' },
			localize,
		);
		const other = new ContactPointsModel(
			env.workspace,
			() => env.view(organization.id),
			() => [],
		);
		other.editor.add();
		assert.equal(other.editor.draft.context, 'business');
	});

	it('makes the first entry of a channel and context the main one, and no later one', async () => {
		assert.equal(await add({ channel: 'email', context: 'billing', value: ' rechnung@example.ch ' }), true);
		assert.equal(model.editor.target, null, 'the form closes once saved');
		assert.equal(await add({ channel: 'email', context: 'billing', value: 'buchhaltung@example.ch' }), true);
		assert.deepEqual(summary(env.view(partyId).aggregate.contactPoints), [
			['buchhaltung@example.ch', 'billing', false],
			['rechnung@example.ch', 'billing', true],
			['rosa@example.ch', 'private', true],
		]);
		assert.equal(env.view(partyId).billing.email, 'rechnung@example.ch', 'invoices go to the billing address');
		assert.equal(env.view(partyId).contactable.email, 'rosa@example.ch', 'the general view keeps the private one');
	});

	it('marks the main entry only where there is a choice, and offers the others to take its place', async () => {
		await add({ channel: 'email', context: 'billing', value: 'rechnung@example.ch' });
		await add({ channel: 'email', context: 'billing', value: 'buchhaltung@example.ch' });
		await add({ channel: 'phone', context: 'private', value: '032 555 11 22' });
		assert.deepEqual(
			model.rows.map((row) => [row.entry.value, row.main, row.promotable]),
			[
				['rosa@example.ch', false, false],
				['rechnung@example.ch', true, false],
				['buchhaltung@example.ch', false, true],
				['032 555 11 22', false, false],
			],
			'e-mails before phones, the main entry of a context first',
		);
	});

	it('switches the main entry, so invoices use it, and switches back on undo', async () => {
		await add({ channel: 'email', context: 'billing', value: 'rechnung@example.ch' });
		await add({ channel: 'email', context: 'billing', value: 'buchhaltung@example.ch' });
		await model.makeMain(pointOf('buchhaltung@example.ch'));
		assert.equal(env.view(partyId).billing.email, 'buchhaltung@example.ch');
		assert.equal(pointOf('rechnung@example.ch').isPrimary, false, 'one main entry per channel and context');
		assert.equal(pointOf('rosa@example.ch').isPrimary, true, 'other contexts keep theirs');

		await env.undos.at(-1)!();
		assert.equal(env.view(partyId).billing.email, 'rechnung@example.ch');
		assert.equal(pointOf('buchhaltung@example.ch').isPrimary, false);
	});

	it('shows the errors of the shared validation and saves nothing', async () => {
		assert.equal(await add({ channel: 'email', context: 'billing', value: '  ' }), false);
		assert.deepEqual(model.editor.fields, { value: '[ui.ws.inline.required]' });
		assert.equal(await add({ channel: 'email', context: 'billing', value: 'nope' }), false);
		assert.deepEqual(model.editor.fields, { value: '[error.ws.invalid_email]' });
		assert.equal(await add({ channel: 'fax', context: 'business', value: 'abc' }), false);
		assert.deepEqual(model.editor.fields, { value: '[error.ws.invalid_phone]' });
		assert.equal(model.editor.target, 'new', 'the form stays open');
		model.editor.clear('value');
		assert.deepEqual(model.editor.fields, {});
		assert.equal(env.view(partyId).aggregate.contactPoints.length, 1);
	});

	it('edits value and context; in a context that has a main entry the moved one is not it', async () => {
		await add({ channel: 'email', context: 'billing', value: 'rechnung@example.ch' });
		const privateMail = pointOf('rosa@example.ch');
		model.edit(privateMail);
		assert.deepEqual(model.editor.draft, {
			channel: 'email',
			context: 'private',
			value: 'rosa@example.ch',
			label: '',
			employmentId: null,
		});
		model.editor.draft = { channel: 'email', context: 'billing', value: 'rosa.neu@example.ch' };
		assert.equal(await model.editor.submit(), true);
		assert.deepEqual(summary(env.view(partyId).aggregate.contactPoints), [
			['rechnung@example.ch', 'billing', true],
			['rosa.neu@example.ch', 'billing', false],
		]);

		await env.undos.at(-1)!();
		assert.deepEqual(summary(env.view(partyId).aggregate.contactPoints), [
			['rechnung@example.ch', 'billing', true],
			['rosa@example.ch', 'private', true],
		]);
	});

	it.each(['remove', 'move'])('repairs the old primary scope and its undo after %s', async (operation) => {
		for (const value of ['second@example.ch', 'third@example.ch'])
			await add({ channel: 'email', context: 'private', value });
		const first = pointOf('rosa@example.ch');
		if (operation === 'move') {
			model.edit(first);
			model.editor.draft = { channel: 'email', context: 'billing', value: first.value };
			assert.equal(await model.editor.submit(), true);
		} else await model.remove(first);
		const undo = env.undos.at(-1)!;
		const rest = env
			.view(partyId)
			.aggregate.contactPoints.filter((p) => p.context === 'private')
			.sort((a, b) => a.id.localeCompare(b.id));
		assert.deepEqual(
			rest.map((p) => p.isPrimary),
			[true, false],
		);
		await model.makeMain(rest[1]);
		await undo();
		assert.deepEqual(
			env
				.view(partyId)
				.aggregate.contactPoints.filter((p) => p.isPrimary)
				.map((p) => p.id),
			[first.id],
		);
	});

	it('writes nothing when the form is saved unchanged', async () => {
		const before = pointOf('rosa@example.ch');
		model.edit(before);
		assert.equal(await model.editor.submit(), true);
		assert.equal(pointOf('rosa@example.ch').revision, before.revision);
		assert.equal(env.undos.length, 0);
	});

	it('removes an entry and puts it back on undo', async () => {
		await model.remove(pointOf('rosa@example.ch'));
		assert.equal(env.view(partyId).contactable.email, null);
		await env.undos.at(-1)!();
		assert.equal(env.view(partyId).contactable.email, 'rosa@example.ch');
	});

	it('edits and promotes labelled numbers per employment and restores their original scope on undo', async () => {
		const org = await createParty(
			env.api,
			{ ...emptyPartyForm('organization'), organizationName: 'Praxis Linde' },
			localize,
		);
		const employment = await env.api.partyEmployments.create({
			personPartyId: partyId,
			organizationPartyId: org.id,
			roleTitle: '',
			department: '',
			startDate: null,
			endDate: null,
			isPrimary: true,
		});
		const base = { channel: 'phone', context: 'business', employmentId: employment.id } as const;
		await add({ ...base, value: '032 555 22 11', label: ' Zentrale ' });
		await add({ ...base, value: '032 555 22 12', label: 'Direktwahl' });
		await add({ ...base, employmentId: null, value: '032 555 99 11' });
		const rows = contactPointRows(env.view(partyId), [env.view(org.id)]);
		assert.equal(rows.find((row) => row.entry.label === 'Zentrale')?.employer, 'Praxis Linde');
		assert.equal(rows.find((row) => row.entry.label === 'Direktwahl')?.promotable, true);
		await model.makeMain(pointOf('032 555 22 12'));
		model.edit(pointOf('032 555 22 12'));
		model.editor.draft.employmentId = null;
		model.editor.draft.label = 'Pikettnummer';
		assert.equal(await model.editor.submit(), true);
		assert.equal(pointOf('032 555 22 12').isPrimary, false);
		assert.equal(pointOf('032 555 22 12').label, 'Pikettnummer');
		await env.undos.at(-1)!();
		assert.equal(pointOf('032 555 22 12').employmentId, employment.id);
		assert.equal(pointOf('032 555 22 12').isPrimary, true);
		assert.equal(pointOf('032 555 22 12').label, 'Direktwahl');
		await model.remove(pointOf('032 555 22 12'));
		await env.undos.at(-1)!();
		assert.equal(pointOf('032 555 22 12').employmentId, employment.id);
	});

	it('links phones and websites, and nothing that is not a web address', () => {
		assert.equal(contactPointHref({ channel: 'mobile', value: '+41 79 555 00 11' }), 'tel:+41795550011');
		assert.equal(contactPointHref({ channel: 'website', value: 'praxis.example' }), 'https://praxis.example');
		assert.equal(contactPointHref({ channel: 'website', value: 'http://praxis.example/a' }), 'http://praxis.example/a');
		assert.equal(contactPointHref({ channel: 'website', value: 'javascript:alert(1)' }), null);
		assert.equal(contactPointHref({ channel: 'email', value: 'rosa@example.ch' }), null);
		assert.equal(contactPointHref({ channel: 'fax', value: '032 555 11 23' }), null);
	});
});

describe('addresses of a party', () => {
	let env: ReturnType<typeof setup>;
	let partyId: PartyId;
	let model: ContactAddressesModel;
	const home = { street: 'Seeweg', houseNumber: '4', zip: '2502', city: 'Biel' };

	beforeEach(async () => {
		env = setup();
		partyId = (await createParty(env.api, form({ address: home }), localize)).id;
		model = new ContactAddressesModel(
			env.workspace,
			() => env.view(partyId),
			() => [],
		);
	});

	it('preserves the existing address when editing its parts inline', async () => {
		const address = model.rows[0]!.entry;
		const changed = { ...home, street: 'Rainweg' };
		assert.equal(model.valueError(address, changed), null);
		await model.saveValue(address, changed);
		assert.equal(model.rows.length, 1);
		assert.equal(model.rows[0]!.entry.id, address.id);
		assert.equal(env.view(partyId).contactable.address?.street, 'Rainweg');
	});

	it('adds a billing address that invoices use, while visits keep the home address', async () => {
		model.editor.add();
		model.editor.draft = {
			context: 'billing',
			street: 'Bahnhofstrasse 57',
			houseNumber: '',
			zip: '3000',
			city: 'Bern',
		};
		assert.equal(await model.editor.submit(), true);
		const view = env.view(partyId);
		assert.deepEqual(view.billing.address, {
			country: 'CH',
			street: 'Bahnhofstrasse',
			houseNumber: '57',
			zip: '3000',
			city: 'Bern',
		});
		assert.deepEqual(view.care.address, { ...home, country: 'CH' });
		assert.deepEqual(
			addressRows(view, []).map((row) => [row.entry.context, row.entry.isPrimary, row.main, row.promotable]),
			[
				['private', true, false, false],
				['billing', true, false, false],
			],
		);
	});

	it('retains an international postcode, supplement and business scope through editing and undo', async () => {
		const org = await createParty(
			env.api,
			{ ...emptyPartyForm('organization'), organizationName: 'Praxis Linde' },
			localize,
		);
		const employment = await env.api.partyEmployments.create({
			personPartyId: partyId,
			organizationPartyId: org.id,
			roleTitle: '',
			department: '',
			startDate: null,
			endDate: null,
			isPrimary: true,
		});
		model.editor.add();
		model.editor.draft = {
			context: 'business',
			employmentId: employment.id,
			street: 'High Street',
			houseNumber: '10',
			zip: 'SW1A 2AA',
			city: 'London',
			country: 'GB',
			extra: ' c/o Front Desk ',
		};
		assert.equal(await model.editor.submit(), true);
		const saved = model.rows.find((row) => row.entry.context === 'business')!.entry;
		assert.deepEqual(
			[saved.employmentId, saved.zip, saved.country, saved.extra, saved.isPrimary],
			[employment.id, 'SW1A 2AA', 'GB', 'c/o Front Desk', true],
		);
		model.edit(saved);
		model.editor.draft.employmentId = null;
		assert.equal(await model.editor.submit(), true);
		await env.undos.at(-1)!();
		assert.equal((await env.api.partyAddresses.get(saved.id)).employmentId, employment.id);
	});

	it('asks for at least a street, a postcode or a city, and for a Swiss postcode', async () => {
		model.editor.add();
		assert.equal(await model.editor.submit(), false);
		assert.deepEqual(model.editor.fields, { street: '[error.ws.address_required]' });
		model.editor.draft = { context: 'private', street: '', houseNumber: '', zip: '25', city: 'Biel' };
		assert.equal(await model.editor.submit(), false);
		assert.deepEqual(model.editor.fields, { zip: '[error.ws.invalid_zip]' });
		assert.equal(env.view(partyId).aggregate.addresses.length, 1);
	});

	it('chooses the main one of two addresses of a context and edits one in place', async () => {
		model.editor.add();
		model.editor.draft = { context: 'private', street: 'Rebenweg', houseNumber: '2', zip: '2503', city: 'Biel' };
		await model.editor.submit();
		const second = env.view(partyId).aggregate.addresses.find((address) => address.street === 'Rebenweg')!;
		assert.equal(second.isPrimary, false);
		await model.makeMain(second);
		assert.equal(env.view(partyId).contactable.address?.street, 'Rebenweg');
		assert.deepEqual(
			model.rows.map((row) => [row.entry.street, row.main, row.promotable]),
			[
				['Rebenweg', true, false],
				['Seeweg', false, true],
			],
		);

		model.edit(env.view(partyId).aggregate.addresses.find((address) => address.street === 'Rebenweg')!);
		model.editor.draft.city = 'Nidau';
		model.editor.draft.zip = '2560';
		assert.equal(await model.editor.submit(), true);
		assert.deepEqual(env.view(partyId).contactable.address, {
			country: 'CH',
			street: 'Rebenweg',
			houseNumber: '2',
			zip: '2560',
			city: 'Nidau',
		});

		await model.remove(env.view(partyId).aggregate.addresses.find((address) => address.street === 'Rebenweg')!);
		assert.equal(env.view(partyId).contactable.address?.street, 'Seeweg');
	});
});

describe('entry editor', () => {
	it('keeps the form open when nothing was saved and closes it otherwise', async () => {
		let outcome: unknown = null;
		const editor = new EntryEditor<string, { value: string }>({
			blank: () => ({ value: '' }),
			check: (draft): EntryFields => (draft.value ? {} : { value: 'required' }),
			save: async () => outcome,
		});
		assert.equal(await editor.submit(), false, 'no form is open');
		editor.edit('a', { value: 'x' });
		assert.equal(await editor.submit(), false);
		assert.equal(editor.target, 'a');
		outcome = undefined;
		assert.equal(await editor.submit(), true);
		assert.equal(editor.target, null);
		editor.add();
		assert.deepEqual([editor.target, editor.draft], ['new', { value: '' }]);
		assert.equal(await editor.submit(), false);
		assert.deepEqual(editor.fields, { value: 'required' });
		editor.close();
		assert.deepEqual([editor.target, editor.fields], [null, {}]);
	});
});
