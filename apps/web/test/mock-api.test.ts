import { saveContactFacet } from '../src/lib/features/contacts/party-facets.ts';
import assert from 'node:assert/strict';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Session } from '../src/lib/session/session.svelte.ts';
import type { AuthGateway } from '../src/lib/session/auth-gateway.ts';
import { MockAuthGateway } from '../src/lib/session/mock-auth.ts';
import { AccountApi, roleFor } from '../src/lib/data/account-api.ts';
import { MockApiError, mockDatabase, type StorageLike } from '../src/lib/data/database.ts';
import { personProfileSchema } from '@clinks/contracts/schemas';
import { createSeed, demoPassword } from '../src/lib/data/seed.ts';
import { readFileSync } from 'node:fs';
import { ContractDemoStore } from '../src/lib/data/contracts/mock-store.ts';
import { demoRecords } from '../src/lib/data/contracts/mock-records.ts';
import { demoTemplates } from '../src/lib/data/contracts/mock-templates.ts';
import { createWebPlatform } from '../src/lib/platform/web.svelte.ts';
import { MockPhysioContracts } from '../src/lib/data/mock-physio-contracts.ts';
import { demoVisitReserve } from '../src/lib/data/mock-spitex-reserve.ts';
import { WorkspaceApi } from '../src/lib/data/workspace-api.ts';
import { duplicateKey } from '../src/lib/features/contacts/csv.ts';
import { buildPartyAggregateFromCache, toPartyView } from '../src/lib/data/parties.ts';
import {
	createParty,
	emptyPartyForm,
	removeParty,
	updateParty,
	writeDecidedIdentity,
	type PartyFormValue,
} from '../src/lib/data/party-writes.ts';
import { moduleBooked, roleGrants } from '@clinks/domain/permissions';
import type { PartyId, TenantId, UserId } from '@clinks/domain/ids';

class MemoryStorage implements StorageLike {
	values = new Map<string, string>();
	limit = Number.POSITIVE_INFINITY;
	getItem(key: string) {
		return this.values.get(key) ?? null;
	}
	setItem(key: string, value: string) {
		if (value.length > this.limit) throw new Error('QuotaExceededError');
		this.values.set(key, value);
	}
	removeItem(key: string) {
		this.values.delete(key);
	}
}

const localize = (key: string) => `[${key}]`;

function setup(options: { failureRate?: number; offline?: boolean } = {}) {
	const storage = new MemoryStorage();
	const conditions = {
		minLatency: 0,
		maxLatency: 0,
		failureRate: options.failureRate ?? 0,
		offline: options.offline ?? false,
	};
	const db = mockDatabase({
		storage,
		seed: () => createSeed(new Date('2026-11-21T10:00:00Z')),
		conditions: () => conditions,
		localize,
		sleep: async () => undefined,
		random: () => 0.5,
	});
	const caller = { userId: null as UserId | null, tenantId: null as TenantId | null };
	const context = {
		tenantId: () => caller.tenantId,
		actorId: () => caller.userId,
		can: (permission: Parameters<typeof roleGrants>[1]) =>
			roleGrants(roleFor(db, caller.userId, caller.tenantId), permission),
		booked: (module: Parameters<typeof moduleBooked>[1]) => {
			const tenant = db.table('tenants').find((row) => row.id === caller.tenantId);
			return tenant ? moduleBooked(tenant, module) : false;
		},
		localize,
	};
	const contracts = new MockPhysioContracts(db, context, storage, {
		files: { readAsDataUrl: vi.fn(), save: vi.fn(), open: vi.fn(), print: vi.fn(), copyText: vi.fn() },
		locale: () => 'de-CH',
		t: localize,
	});
	const api = new WorkspaceApi(db, context, null, contracts);
	const account = new AccountApi(db, { userId: () => caller.userId, tenantId: () => caller.tenantId, localize });
	const as = (email: string, tenantName?: string) => {
		const user = db.table('users').find((row) => row.email === email)!;
		caller.userId = user.id;
		const memberships = db.table('memberships').filter((row) => row.userId === user.id);
		const tenant = db
			.table('tenants')
			.find((row) =>
				tenantName ? row.name === tenantName : memberships.some((membership) => membership.tenantId === row.id),
			);
		caller.tenantId = tenant?.id ?? null;
		return user;
	};
	return { db, api, account, as, storage, conditions, contracts, context };
}

describe('mock API', () => {
	let env: ReturnType<typeof setup>;
	beforeEach(() => {
		env = setup();
	});

	it('waits for the fallback workspace if the active membership disappears during refresh', async () => {
		const gateway: AuthGateway = new MockAuthGateway(env.account, localize);
		const selection = vi.spyOn(gateway, 'switchTenant');
		const session = new Session(env.account, gateway, {
			read: (key) => env.storage.getItem(key),
			write: (key, value) => env.storage.setItem(key, value),
			remove: (key) => env.storage.removeItem(key),
		});
		await session.signIn('besi@stille.ch', demoPassword);
		const original = session.tenantId;
		const remaining = session.memberships.find((member) => member.tenantId !== original);
		assert.ok(original && remaining);
		selection.mockClear();
		await session.refresh();
		await session.switchTenant(original);
		assert.equal(selection.mock.calls.length, 0);
		env.db.replace(
			'memberships',
			env.db
				.table('memberships')
				.filter((member) => member.userId !== session.user?.id || member.tenantId !== original),
		);
		const started = Promise.withResolvers<void>();
		const selected = Promise.withResolvers<void>();
		selection.mockImplementationOnce(async () => {
			started.resolve();
			await selected.promise;
		});
		const refreshing = session.refresh();
		await started.promise;
		assert.equal(session.tenantId, original);
		selected.resolve();
		await refreshing;
		assert.deepEqual(selection.mock.calls, [[remaining.tenantId]]);
		assert.equal(session.tenantId, remaining.tenantId);
		assert.equal(JSON.parse(env.storage.getItem('clinks.workspace.session')!).tenantId, remaining.tenantId);
	});

	it('keeps tenants apart', async () => {
		env.as('besi@stille.ch', 'Stille Physio');
		const physio = await env.api.parties.list();
		env.as('besi@stille.ch', 'Stille Spitex Seeland');
		const spitex = await env.api.parties.list();
		assert.ok(physio.length > 0 && spitex.length > 0);
		assert.equal(
			physio.some((contact) => spitex.some((other) => other.id === contact.id)),
			false,
		);
	});

	it('rejects actions the role does not allow', async () => {
		env.as('jonas.keller@stille.ch');
		await assert.rejects(
			env.api.tasks.list(),
			(error: MockApiError) => error.code === 'unauthorized' && error.message === '[error.unauthorized]',
		);
		assert.ok((await env.api.invoices.list()).length > 0);
	});

	it('rejects stale writes with a conflict', async () => {
		env.as('besi@stille.ch');
		const [party] = await env.api.parties.list();
		await env.api.parties.update(party.id, party.revision, { notes: 'first' });
		await assert.rejects(
			env.api.parties.update(party.id, party.revision, { notes: 'second' }),
			(error: MockApiError) => error.code === 'conflict',
		);
	});

	it('returns localized field errors from the shared schema', async () => {
		env.as('besi@stille.ch');
		const [person] = await env.api.partyPeople.list();
		await assert.rejects(
			env.api.partyPeople.update(person.id, person.revision, { lastName: '' }),
			(error: MockApiError) => error.code === 'validation' && error.fields.lastName === '[error.ws.required]',
		);
		const [point] = await env.api.partyContactPoints.list((row) => row.channel === 'email');
		await assert.rejects(
			env.api.partyContactPoints.update(point.id, point.revision, { value: 'nope' }),
			(error: MockApiError) => error.code === 'validation' && error.fields.value === '[error.ws.invalid_email]',
		);
		assert.equal(personProfileSchema.safeParse(person).success, true);
	});

	it('writes an audit entry for every change and supports undo', async () => {
		env.as('besi@stille.ch');
		const before = env.db.table('audit').length;
		const [task] = await env.api.tasks.list();
		await env.api.tasks.remove(task.id);
		await env.api.tasks.restore(task);
		const entries = env.db.table('audit').slice(before);
		assert.deepEqual(
			entries.map((entry) => entry.action),
			['task.deleted', 'task.restored'],
		);
		assert.ok((await env.api.tasks.list()).some((row) => row.id === task.id));
	});

	it('fails on purpose when offline or when the failure rate hits', async () => {
		env.as('besi@stille.ch');
		env.conditions.offline = true;
		await assert.rejects(env.api.parties.list(), (error: MockApiError) => error.code === 'offline');
		env.conditions.offline = false;
		env.conditions.failureRate = 1;
		await assert.rejects(env.api.parties.list(), (error: MockApiError) => error.code === 'internal');
	});

	it('rolls back a write when browser storage is full', async () => {
		env.as('besi@stille.ch');
		const [party] = await env.api.parties.list();
		env.storage.limit = 10;
		await assert.rejects(
			env.api.parties.update(party.id, party.revision, { notes: 'x' }),
			(error: MockApiError) => error.code === 'storage_full',
		);
		assert.equal(env.db.table('parties').find((row) => row.id === party.id)?.notes, party.notes);
	});

	it('survives a reload from storage', async () => {
		env.as('besi@stille.ch');
		const [party] = await env.api.parties.list();
		await env.api.parties.update(party.id, party.revision, { notes: 'persisted' });
		const reloaded = mockDatabase({
			storage: env.storage,
			seed: () => createSeed(),
			conditions: () => env.conditions,
			localize,
			sleep: async () => undefined,
		});
		assert.equal(reloaded.table('parties').find((row) => row.id === party.id)?.notes, 'persisted');
	});
});

describe('parties', () => {
	it('routes successive and overlapping facet edits to one fresh record per role', async () => {
		const { api, db, as } = setup();
		as('besi@stille.ch');
		const person = await createParty(api, { ...emptyPartyForm(), firstName: 'Facet', lastName: 'Test' }, localize);
		for (const role of ['employee', 'payer', 'referrer'] as const)
			await api.partyRoles.create({ partyId: person.id, role, status: null });
		await Promise.all([
			saveContactFacet(api, person, 'employee', 'jobTitle', 'Therapeut'),
			saveContactFacet(api, person, 'employee', 'weeklyTargetMinutes', '2400'),
			saveContactFacet(api, person, 'finance', 'paymentTermDays', '30'),
			saveContactFacet(api, person, 'referrer', 'institution', 'Praxis'),
		]);
		expect(db.table('employeeFacets').filter((r) => r.partyId === person.id)).toMatchObject([
			{ jobTitle: 'Therapeut', weeklyTargetMinutes: 2400 },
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
			(error: MockApiError) =>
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

	it('upgrades historical demo templates and exposes original signed bytes while pending old links remain authoritative', async () => {
		env.as('besi@stille.ch', 'Stille Physio');
		const tenant = env.context.tenantId()!,
			patient = env.db.table('partyRoles').find((p) => p.tenantId === tenant && p.role === 'patient')!.partyId;
		const template = await env.contracts.saveTemplate(
			{ title: 'Archiv', body: 'Historische Vorlage' },
			crypto.randomUUID(),
		);
		const pending = await env.contracts.issue(
			patient,
			{ title: 'Ausgestellt', body: 'Unveränderter Text' },
			crypto.randomUUID(),
		);
		const signed = await env.contracts.issue(patient, { title: 'Original', body: 'Originaltext' }, crypto.randomUUID());
		const bytes = readFileSync(new URL('./e2e/fixtures/practice-base.pdf', import.meta.url));
		const key = 'clinks.demo.physio-contracts.v1',
			old = JSON.parse(env.storage.getItem(key)!);
		const completed = old.contracts.find((r: { summary: { id: string } }) => r.summary.id === signed.contract.id);
		completed.summary.status = 'signed';
		completed.summary.signedAt = completed.summary.issuedAt;
		completed.pdf = 'data:application/pdf;base64,' + bytes.toString('base64');
		env.storage.setItem(key, JSON.stringify(old));
		const upgraded = new ContractDemoStore(env.db, env.context, env.storage, createWebPlatform(), env.contracts),
			records = demoRecords(upgraded),
			templates = demoTemplates(upgraded);
		assert.deepEqual(
			new Set((await records.list({ partyId: patient })).map((r) => r.id)),
			new Set([pending.contract.id, signed.contract.id]),
		);
		assert.deepEqual(Buffer.from(await (await records.pdf(signed.contract.id)).arrayBuffer()), bytes);
		assert.equal((await env.contracts.details(pending.token)).body, 'Unveränderter Text');
		assert.equal((await templates.get(template.id)).version?.versionNumber, 1);
		await templates.patch(template.id, { revision: template.revision, title: 'Bearbeitet' });
		assert.equal((await templates.list('physio')).length, 1);
		assert.equal((await templates.get(template.id)).title, 'Bearbeitet');
		await templates.archive(template.id);
		assert.equal((await templates.list('physio')).length, 0);
		await records.revoke(pending.contract.id);
		await assert.rejects(env.contracts.details(pending.token));
		assert.equal((await records.get(pending.contract.id)).status, 'revoked');
		assert.ok(!env.storage.getItem('clinks.demo.contracts.v1')!.includes('base64,'));
		env.as('besi@stille.ch', 'Stille Spitex Seeland');
		assert.deepEqual(await records.list({}), []);
		await assert.rejects(records.pdf(signed.contract.id));
	});

	it('retains the clinical archive on deletion and preserves its issued content on merge', async () => {
		env.as('besi@stille.ch', 'Stille Physio');
		const kept = await createParty(env.api, form(), localize);
		const source = env.db
			.table('partyRoles')
			.find((row) => row.tenantId === kept.tenantId && row.role === 'patient')!.partyId;
		const { contract } = await env.contracts.issue(
			source,
			{ title: 'Archivtest', body: 'Testvereinbarung' },
			crypto.randomUUID(),
		);
		await assert.rejects(
			env.api.parties.remove(source),
			(error: MockApiError) => error.code === 'conflict' && error.serverCode === 'error.ws.patient_contracts_retained',
		);
		const originalWrite = env.storage.setItem.bind(env.storage);
		const write = vi.spyOn(env.storage, 'setItem').mockImplementation((key, value) => {
			if (key.includes('physio-contracts')) throw new Error('QuotaExceededError');
			originalWrite(key, value);
		});
		await assert.rejects(env.api.mergeParties(kept.id, source), (error: MockApiError) => error.code === 'storage_full');
		write.mockRestore();
		assert.deepEqual(await env.contracts.list(source), [contract]);
		await env.api.mergeParties(kept.id, source);
		assert.equal(env.contracts.hasPatient(kept.tenantId, source), false);
		assert.deepEqual(await env.contracts.list(kept.id), [contract]);
	});

	it('merges two parties and keeps what was decided, also a blank', async () => {
		const kept = await createParty(env.api, form({ firstName: '', phone: '032 111 11 11' }), localize);
		const other = await createParty(env.api, form({ firstName: 'Rosa', phone: '079 222 22 22' }), localize);
		await env.api.mergeParties(kept.id, other.id);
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
			(error: MockApiError) => error.code === 'conflict' && error.message === '[error.ws.party_in_use]',
		);
		assert.ok(view(invoice.partyId).aggregate.contactPoints.length > 0, 'nothing of it was removed');
	});
});

describe('account API', () => {
	it('signs in with the demo password only', async () => {
		const env = setup();
		await assert.rejects(
			env.account.signIn('besi@stille.ch', 'wrong'),
			(error: MockApiError) => error.message === '[error.invalid_credentials]',
		);
		assert.equal((await env.account.signIn('BESI@stille.ch', demoPassword)).firstName, 'Besi');
	});

	it('protects the last active administrator', async () => {
		const env = setup();
		env.as('besi@stille.ch', 'Stille Physio');
		const { members, roles } = await env.account.members();
		const me = members.find((member) => member.user.email === 'besi@stille.ch')!;
		const user = roles.find((role) => role.kind === 'user')!;
		await assert.rejects(
			env.account.changeMember(me.membership.id, { roleId: user.id }),
			(error: MockApiError) => error.message === '[error.ws.last_administrator]',
		);
	});

	it('shows sign-ins and hands back future visits when someone is deactivated', async () => {
		const env = setup();
		env.as('besi@stille.ch', 'Stille Spitex Seeland');
		const { members } = await env.account.members();
		const daniel = members.find((member) => member.user.firstName === 'Daniel')!;
		assert.equal(daniel.access?.devices, 1);
		const now = new Date().toISOString();
		const ahead = (await env.api.appointments.list()).filter(
			(row) => row.kind === 'spitex' && row.assigneeId === daniel.user.id && row.start >= now,
		);
		assert.ok(ahead.length > 0);
		const reserves = demoVisitReserve(env.db, env.context);
		const open = await env.api.appointments.update(ahead[0].id, ahead[0].revision, { assigneeId: null });
		const ruth = members.find((member) => member.user.firstName === 'Ruth')!;
		const queue = await reserves.save(open.id, open.revision, [daniel.user.id, ruth.user.id]);
		const confirmed = await reserves.decide(open.id, queue.revision, daniel.user.id, 'confirm');
		expect(confirmed.confirmedUserId).toBe(daniel.user.id);
		await env.account.changeMember(daniel.membership.id, { status: 'inactive', releaseVisits: true });
		const reopened = await reserves.get(open.id);
		expect(reopened.confirmedUserId).toBeNull();
		expect(reopened.candidates).toEqual([
			{ userId: daniel.user.id, status: 'declined' },
			{ userId: ruth.user.id, status: 'pending' },
		]);
		const after = await env.api.appointments.list((row) => ahead.some((visit) => visit.id === row.id));
		assert.ok(after.every((row) => row.assigneeId === null));
		const changed = (await env.account.members()).members.find((member) => member.user.id === daniel.user.id)!;
		assert.equal(changed.access?.devices, 0);
		const log = await env.api.audit.list((entry) => entry.target.id === daniel.membership.id);
		assert.deepEqual(
			log.map((entry) => entry.action),
			['membership.deactivated'],
		);
	});

	it('runs the invitation flow end to end', async () => {
		const env = setup();
		env.as('besi@stille.ch', 'Stille Physio');
		const { roles } = await env.account.members();
		const invitation = await env.account.invite('neu@example.ch', roles.find((role) => role.kind === 'user')!.id);
		await assert.rejects(
			env.account.invite('sandra.roth@stille.ch', invitation.roleId),
			(error: MockApiError) => error.fields.email === '[error.ws.already_member]',
		);
		const details = await env.account.invitationDetails(invitation.id);
		assert.equal(details.tenantName, 'Stille Physio');
		assert.equal(details.existingUser, false);
		await env.account.acceptInvitation(invitation.id, { firstName: 'Neu', lastName: 'Person' });
		assert.equal((await env.account.signIn('neu@example.ch', demoPassword)).firstName, 'Neu');
		await assert.rejects(env.account.invitationDetails(invitation.id));
	});

	it('keeps the protected roles unchanged', async () => {
		const env = setup();
		env.as('besi@stille.ch', 'Stille Physio');
		const { roles } = await env.account.members();
		const administrator = roles.find((role) => role.kind === 'administrator')!;
		await assert.rejects(
			env.account.saveRole({ id: administrator.id, name: 'X', permissions: [] }),
			(error: MockApiError) => error.message === '[error.ws.protected_role]',
		);
		const custom = await env.account.saveRole({ id: null, name: 'Praktikum', permissions: ['contacts.read'] });
		await env.account.deleteRole(custom.id);
	});

	it('only lets super administrators into the platform view', async () => {
		const env = setup();
		env.as('besi@stille.ch');
		await assert.rejects(env.account.platformTenants());
		env.as('admin@clinks.ch');
		assert.equal((await env.account.platformTenants()).length, 2);
	});
});

describe('storage settings', () => {
	const infomaniak = {
		provider: 'infomaniak' as const,
		endpoint: 'https://s3.pub1.infomaniak.cloud',
		region: 'dc3-a',
		bucket: 'stille-physio-docs',
		accessKeyId: 'EC2ACCESS',
		secretAccessKey: '',
		pathStyle: true,
		acknowledgeLocation: false,
	};

	it('keeps the secret on the server and asks for it again for a new key', async () => {
		const env = setup();
		env.as('besi@stille.ch', 'Stille Physio');
		assert.equal(await env.account.storageSettings(), null);
		await assert.rejects(
			env.account.saveStorageSettings(infomaniak),
			(error: MockApiError) => error.fields.secretAccessKey === '[error.ws.required]',
		);
		const saved = await env.account.saveStorageSettings({ ...infomaniak, secretAccessKey: 'top-secret-9876' });
		assert.equal(saved?.secretHint, '9876');
		assert.equal('secretAccessKey' in saved!, false);
		const kept = await env.account.saveStorageSettings({ ...infomaniak, bucket: 'stille-physio-archive' });
		assert.equal(kept?.secretHint, '9876');
		await assert.rejects(env.account.saveStorageSettings({ ...infomaniak, accessKeyId: 'OTHER' }));
		const exported = JSON.stringify(await env.account.exportTenantData());
		assert.equal(exported.includes('top-secret-9876'), false);
	});

	it('requires consent before health data leaves Switzerland', async () => {
		const env = setup();
		env.as('besi@stille.ch', 'Stille Physio');
		const r2 = {
			...infomaniak,
			provider: 'cloudflare' as const,
			endpoint: 'https://0123456789abcdef0123456789abcdef.eu.r2.cloudflarestorage.com',
			region: 'auto',
			secretAccessKey: 'r2-secret',
		};
		await assert.rejects(
			env.account.saveStorageSettings({ ...r2, endpoint: 'https://.eu.r2.cloudflarestorage.com' }),
			(error: MockApiError) => error.fields.endpoint === '[error.ws.storage_cloudflare_account]',
		);
		await assert.rejects(
			env.account.saveStorageSettings(r2),
			(error: MockApiError) => error.fields.acknowledgeLocation === '[error.ws.storage_location_consent]',
		);
		const saved = await env.account.saveStorageSettings({ ...r2, acknowledgeLocation: true });
		assert.ok(saved?.locationAcknowledgedAt);
		assert.equal((await env.account.testStorageConnection()).ok, true);
		assert.equal(await env.account.saveStorageSettings({ ...infomaniak, provider: 'clinks' }), null);
		assert.equal(await env.account.storageSettings(), null);
	});

	it('is per tenant and only for administrators', async () => {
		const env = setup();
		env.as('besi@stille.ch', 'Stille Physio');
		await env.account.saveStorageSettings({ ...infomaniak, secretAccessKey: 'physio-only' });
		env.as('besi@stille.ch', 'Stille Spitex Seeland');
		assert.equal(await env.account.storageSettings(), null);
		env.as('jonas.keller@stille.ch');
		await assert.rejects(env.account.storageSettings(), (error: MockApiError) => error.code === 'unauthorized');
	});
});
