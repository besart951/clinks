import { proposeRenewal } from '../src/lib/features/care/order-draft.ts';
import { VisitReports, mayReviewReports } from '../src/lib/features/care/visit-reports.svelte.ts';
import { CareMonths, VisitServices } from '../src/lib/features/care/care-services.svelte.ts';
import { saveContactFacet } from '../src/lib/features/contacts/party-facets.ts';
import assert from 'node:assert/strict';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Session } from '../src/lib/session/session.svelte.ts';
import type { AuthGateway } from '../src/lib/session/auth-gateway.ts';
import { MockAuthGateway } from '../src/lib/demo/auth.ts';
import { roleFor } from '../src/lib/data/account.ts';
import { AccountApi } from '../src/lib/demo/account-api.ts';
import { mockDatabase, type StorageLike } from '../src/lib/data/database.ts';
import { ApiError } from '../src/lib/data/api-error.ts';
import { personProfileSchema } from '@clinks/contracts/schemas';
import { createSeed, demoPassword, demoRowsFor } from '../src/lib/demo/seed.ts';
import { ContractDemoStore } from '../src/lib/demo/contracts/store.ts';
import { demoRecords } from '../src/lib/demo/contracts/records.ts';
import { demoTemplates } from '../src/lib/demo/contracts/templates.ts';
import { demoVisitReserve } from '../src/lib/demo/spitex-reserve.ts';
import { WorkspaceApi } from '../src/lib/data/workspace-api.ts';
import { checkPhysioInvoiceWrite } from '../src/lib/demo/physio-billing.ts';
import { DemoWorkspaceTables } from '../src/lib/demo/workspace-tables.ts';
import { duplicateKey } from '../src/lib/features/contacts/csv.ts';
import { buildPartyAggregateFromCache, toPartyView } from '../src/lib/data/parties.ts';
import {
	createParty,
	emptyPartyForm,
	removeParty,
	updateParty,
	writeDecidedIdentity,
	writePatientFacet,
	writeClientFacet,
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
	const contracts = new ContractDemoStore(db, context, storage);
	const tables = new DemoWorkspaceTables(db, context, contracts);
	const api = new WorkspaceApi(tables, context);
	const account = new AccountApi(
		db,
		{ userId: () => caller.userId, tenantId: () => caller.tenantId, localize },
		{ password: demoPassword, starterRows: demoRowsFor },
	);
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
	return { db, api, tables, account, as, storage, conditions, contracts, context };
}

describe('mock API', () => {
	let env: ReturnType<typeof setup>;
	beforeEach(() => {
		env = setup();
	});

	it('checks a draft against the selected patient, including a change of recipient', () => {
		env.as('besi@stille.ch', 'Stille Physio');
		const { db, context } = env;
		const prescription = db.table('prescriptions').find((row) => row.tenantId === context.tenantId())!;
		const invoice = db
			.table('invoices')
			.find((row) => row.tenantId === context.tenantId() && row.partyId !== prescription.partyId)!;
		const draft = {
			...invoice,
			kind: 'invoice' as const,
			status: 'draft' as const,
			appointmentIds: [],
			physioCase: {
				law: 'KVG',
				reason: 'disease',
				diagnosis: '',
				prescriptionId: prescription.id,
				referrerGln: '',
				sex: null,
				billingMode: 'tiers_garant',
			} as const,
		};
		const matching = { ...draft, partyId: prescription.partyId };
		const mismatch = { serverCode: 'error.ws.invoice.recipient_mismatch' };
		assert.throws(() => checkPhysioInvoiceWrite(db, context, null, draft), mismatch);
		assert.doesNotThrow(() => checkPhysioInvoiceWrite(db, context, null, matching));
		assert.throws(() => checkPhysioInvoiceWrite(db, context, matching, { ...draft, physioCase: null }), mismatch);
		const tariff = {
			description: 'Behandlung',
			quantity: 1,
			unitPrice: 5425,
			vatRate: 0,
			code: '7301',
			points: 48,
			pointValue: 1130,
		} as const;
		assert.throws(() => checkPhysioInvoiceWrite(db, context, null, { ...draft, physioCase: null, lines: [tariff] }), {
			serverCode: 'error.ws.physio.case_required',
		});
	});

	it.each([
		['2026-11-15T08:00:00Z', '2026-11-10', '2026-11-20', true],
		['2026-11-15T08:00:00Z', '2026-12-01', '2026-12-31', false],
		['2026-10-31T23:30:00Z', '2026-11-01', '2026-11-01', true],
	] as const)(
		'keeps visit, monthly overview and demo close in sync at %s for %s',
		async (start, validFrom, validUntil, covered) => {
			const user = env.as('besi@stille.ch', 'Stille Spitex Seeland');
			const { db, api, context } = env;
			const tenant = db.table('tenants').find((t) => t.id === context.tenantId())!;
			const service = db.table('visitServices').find((s) => s.tenantId === tenant.id)!;
			const visit = db.table('appointments').find((a) => a.id === service.appointmentId)!;
			const order = db.table('careOrders').find((o) => o.partyId === service.partyId)!;
			visit.start = start;
			service.minutes = 20;
			service.category = 'b';
			order.validFrom = validFrom;
			order.validUntil = validUntil;
			order.items = [{ id: 'b1', category: 'b', activity: service.activity, minutesPerMonth: 60 }];
			db.replace('visitServices', [service]);
			const workspace = { db, api, session: { user, tenant } };
			const months = new CareMonths(workspace);
			months.month = '2026-11-01';
			const visitServices = new VisitServices(workspace, visit);
			await Promise.all([months.resource.reload(), visitServices.resource.reload()]);
			expect(visitServices.order?.id).toBe(covered ? order.id : undefined);
			const [row] = months.rows;
			expect(row.recorded.b).toBe(20);
			expect(row.ordered.b).toBe(covered ? 60 : 0);
			expect(row.needsReason).toBe(!covered);
			if (!covered)
				await expect(months.close(row, ' ')).rejects.toMatchObject({ serverCode: 'error.ws.care.reason_required' });
			await months.close(row, covered ? '' : 'Keine Verordnung');
			await visitServices.resource.reload();
			expect(visitServices.locked).toBe(true);
			await expect(api.visitServices.remove(service.id)).rejects.toMatchObject({
				serverCode: 'error.ws.care.month_closed',
			});
		},
	);

	it('does not let a draft renewal reassign a visit in an already closed month', async () => {
		env.as('besi@stille.ch', 'Stille Spitex Seeland');
		const { db, api, context } = env;
		const service = db.table('visitServices').find((row) => row.tenantId === context.tenantId())!;
		const visit = db.table('appointments').find((v) => v.id === service.appointmentId)!;
		const order = db.table('careOrders').find((o) => o.partyId === service.partyId)!;
		visit.start = '2026-11-14T23:10:00Z';
		order.validFrom = '2026-11-01';
		order.validUntil = '2026-11-15';
		db.replace('visitServices', [service]);
		db.replace('careOrders', [order]);
		db.replace('careMonths', []);
		await api.careMonths.create({
			partyId: order.partyId,
			month: '2026-11-01',
			reason: 'Geprüft',
			releasedAt: null,
			releasedBy: null,
		});
		const proposed = proposeRenewal(order);
		expect(proposed.validFrom).toBe('2026-11-16');
		expect(proposed.validUntil).toBe('');
		expect(proposed.assessedOn).toBeNull();
		expect(proposed.diagnoses).toBe('');
		expect(proposed.doctor).toBe(order.doctor);
		expect(proposed.items.map((o) => o.id)).not.toEqual(order.items.map((o) => o.id));
		const input = { ...proposed, validUntil: '2027-02-15', partyId: order.partyId, referrerPartyId: null };
		await expect(api.careOrders.create({ ...input, validFrom: '2026-11-15' })).rejects.toMatchObject({
			serverCode: 'error.ws.care.month_closed',
		});
		const next = await api.careOrders.create(input);
		expect(next.id).not.toBe(order.id);
		expect(db.table('careOrders')).toHaveLength(2);
		await expect(api.careOrders.remove(order.id)).rejects.toMatchObject({ serverCode: 'error.ws.care.month_closed' });
		expect(db.table('careOrders')).toContainEqual(order);
	});

	it('waits for full report access, the initial sync and the actual notes before showing gaps', async () => {
		expect(mayReviewReports(true, null)).toBe(true);
		expect(mayReviewReports(true, { lastSyncedAt: null })).toBe(false);
		expect(mayReviewReports(false, { lastSyncedAt: new Date() })).toBe(false);
		const user = env.as('besi@stille.ch', 'Stille Spitex Seeland');
		const { db, api, context } = env;
		const tenant = db.table('tenants').find((t) => t.id === context.tenantId())!;
		const line = db.table('visitServices').find((s) => s.tenantId === tenant.id)!;
		const visit = db.table('appointments').find((a) => a.id === line.appointmentId)!;
		db.replace('appointments', [{ ...visit, start: '2026-10-31T23:20:00Z' }]);
		db.replace('notes', []);
		const workspace = { db, api, session: { tenant, user, can: context.can } };
		const months = new CareMonths(workspace);
		months.month = '2026-11-01';
		await months.resource.reload();
		expect(months.missing).toHaveLength(0);
		const reports = new VisitReports(workspace, months);
		expect(reports.rows).toHaveLength(0);
		const disconnect = reports.source.connect();
		try {
			await expect.poll(() => reports.rows.length).toBe(1);
			const [entry] = reports.rows;
			expect(await reports.append(entry, '    ')).toBe(false);
			expect(await reports.append(entry, '  Stabil  ')).toBe(true);
			await expect.poll(() => reports.rows.length).toBe(0);
			const [saved] = db.table('notes');
			expect(saved).toMatchObject({
				kind: 'spitex',
				partyId: visit.partyId,
				appointmentId: visit.id,
				authorId: user.id,
				date: '2026-11-01',
				assessment: 'Stabil',
			});
			expect(await reports.append(entry, 'Duplicate')).toBe(false);
			expect(months.missing).toHaveLength(0);
		} finally {
			disconnect();
		}
	});

	it('recomputes missing records on sync, removal and month closure even without a billing row', async () => {
		const user = env.as('besi@stille.ch', 'Stille Spitex Seeland');
		const { db, api, context } = env;
		const tenant = db.table('tenants').find((t) => t.id === context.tenantId())!;
		const line = db.table('visitServices').find((row) => row.tenantId === tenant.id)!;
		const visit = db.table('appointments').find((row) => row.id === line.appointmentId)!;
		const months = new CareMonths({ db, api, session: { user, tenant } });
		months.month = '2026-11-01';
		db.replace('appointments', [{ ...visit, start: '2026-11-01T07:30:00Z' }]);
		db.replace('visitServices', []);
		const disconnect = months.resource.connect();
		try {
			await expect.poll(() => months.missing.length).toBe(1);
			expect(months.rows).toHaveLength(0);
			expect(months.missing[0].closed).toBe(false);
			db.merge({ visitServices: [line] });
			await expect.poll(() => months.missing.length).toBe(0);
			await months.close(months.rows[0], 'Abschluss');
			db.replace('visitServices', []);
			db.touch('visitServices');
			await expect.poll(() => months.missing[0]?.closed).toBe(true);
			db.replace('parties', []);
			db.touch('parties');
			await expect.poll(() => months.missing.length).toBe(0);
		} finally {
			disconnect();
		}
	});

	it.each(['account', 'tenant'])('stops a notification batch after a change of %s', async (change) => {
		const user = env.as('besi@stille.ch', 'Stille Physio');
		const people = (await env.api.people()).map(({ id }) => id).filter((id) => id !== user.id);
		expect(people.length).toBeGreaterThan(1);
		const create = env.api.notifications.create.bind(env.api.notifications);
		const sent = vi.spyOn(env.api.notifications, 'create').mockImplementationOnce(async (...args) => {
			const result = await create(...args);
			if (change === 'tenant') env.as('besi@stille.ch', 'Stille Spitex Seeland');
			else env.as('nicole.weber@stille.ch', 'Stille Physio');
			return result;
		});
		await env.api.notify(
			people,
			'system',
			{ key: 'ui.ws.notification.campaign_review', params: { target: 'Test' } },
			'/mail/campaigns',
		);
		expect(sent).toHaveBeenCalledTimes(1);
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
			(error: ApiError) => error.code === 'unauthorized' && error.message === '[error.unauthorized]',
		);
		assert.ok((await env.api.invoices.list()).length > 0);
	});

	it('rejects stale writes with a conflict', async () => {
		env.as('besi@stille.ch');
		const [party] = await env.api.parties.list();
		await env.api.parties.update(party.id, party.revision, { notes: 'first' });
		await assert.rejects(
			env.api.parties.update(party.id, party.revision, { notes: 'second' }),
			(error: ApiError) => error.code === 'conflict',
		);
	});

	it('returns localized field errors from the shared schema', async () => {
		env.as('besi@stille.ch');
		const [person] = await env.api.partyPeople.list();
		await assert.rejects(
			env.api.partyPeople.update(person.id, person.revision, { lastName: '' }),
			(error: ApiError) => error.code === 'validation' && error.fields.lastName === '[error.ws.required]',
		);
		const [point] = await env.api.partyContactPoints.list((row) => row.channel === 'email');
		await assert.rejects(
			env.api.partyContactPoints.update(point.id, point.revision, { value: 'nope' }),
			(error: ApiError) => error.code === 'validation' && error.fields.value === '[error.ws.invalid_email]',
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
		await assert.rejects(env.api.parties.list(), (error: ApiError) => error.code === 'offline');
		env.conditions.offline = false;
		env.conditions.failureRate = 1;
		await assert.rejects(env.api.parties.list(), (error: ApiError) => error.code === 'internal');
	});

	it('rolls back a write when browser storage is full', async () => {
		env.as('besi@stille.ch');
		const [party] = await env.api.parties.list();
		env.storage.limit = 10;
		await assert.rejects(
			env.api.parties.update(party.id, party.revision, { notes: 'x' }),
			(error: ApiError) => error.code === 'storage_full',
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
		const templates = demoTemplates(env.contracts);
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
		await assert.rejects(env.tables.mergeParties(kept.id, source), (error: ApiError) => error.code === 'storage_full');
		write.mockRestore();
		assert.equal((await records.get(id)).partyId, source);
		await env.tables.mergeParties(kept.id, source);
		assert.deepEqual(env.contracts.scopesForParty(kept.tenantId, source), []);
		const merged = await records.get(id);
		assert.equal(merged.partyId, kept.id);
		assert.deepEqual(merged.documentJson, original.documentJson);
	});

	it('merges two parties and keeps what was decided, also a blank', async () => {
		const kept = await createParty(env.api, form({ firstName: '', phone: '032 111 11 11' }), localize);
		const other = await createParty(env.api, form({ firstName: 'Rosa', phone: '079 222 22 22' }), localize);
		await env.tables.mergeParties(kept.id, other.id);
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

describe('account API', () => {
	it('signs in with the demo password only', async () => {
		const env = setup();
		await assert.rejects(
			env.account.signIn('besi@stille.ch', 'wrong'),
			(error: ApiError) => error.message === '[error.invalid_credentials]',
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
			(error: ApiError) => error.message === '[error.ws.last_administrator]',
		);
	});

	it('shows sign-ins and hands back future visits when someone is deactivated', async ({ onTestFinished }) => {
		vi.useFakeTimers({ toFake: ['Date'] });
		onTestFinished(() => {
			vi.useRealTimers();
		});
		vi.setSystemTime(new Date('2026-11-21T10:00:00Z'));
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
			(error: ApiError) => error.fields.email === '[error.ws.already_member]',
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
			(error: ApiError) => error.message === '[error.ws.protected_role]',
		);
		const custom = await env.account.saveRole({ id: null, name: 'Praktikum', permissions: ['contacts.read'] });
		await env.account.deleteRole(custom.id);
	});

	it('only lets super administrators into the platform view', async () => {
		const env = setup();
		env.as('besi@stille.ch');
		await assert.rejects(env.account.platform.tenants());
		env.as('admin@clinks.ch');
		assert.equal((await env.account.platform.tenants()).length, 2);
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
			(error: ApiError) => error.fields.secretAccessKey === '[error.ws.required]',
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
			(error: ApiError) => error.fields.endpoint === '[error.ws.storage_cloudflare_account]',
		);
		await assert.rejects(
			env.account.saveStorageSettings(r2),
			(error: ApiError) => error.fields.acknowledgeLocation === '[error.ws.storage_location_consent]',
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
		await assert.rejects(env.account.storageSettings(), (error: ApiError) => error.code === 'unauthorized');
	});
});
