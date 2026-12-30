import { expect, it, vi } from 'vitest';
import type { ClientStatus } from '@clinks/domain/client-status';
import { newId, type LabelId, type PartyId, type TenantId } from '@clinks/domain/ids';
import { ClientsModel } from '../src/lib/features/spitex/clients.svelte.ts';
import { setup } from './support/demo.ts';

function directory() {
	const { api, db, context, as } = setup();
	as('besi@stille.ch', 'Stille Spitex Seeland');
	const tenantId = context.tenantId()!;
	const tenant = db.table('tenants').find((row) => row.id === tenantId)!;
	const person = db.table('parties').find((row) => row.tenantId === tenantId && row.kind === 'person')!;
	const role = db.table('partyRoles').find((row) => row.tenantId === tenantId && row.role === 'client')!;
	const appointment = db.table('appointments').find((row) => row.kind === 'spitex')!;
	const order = db.table('careOrders')[0];
	const facet = db.table('clientFacets')[0];
	const region = db.table('labels').find((row) => row.tenantId === tenantId)!.id;
	db.replace('parties', []);
	db.replace('partyRoles', []);
	db.replace('appointments', []);
	db.replace('careOrders', []);
	db.replace('clientFacets', []);
	db.replace('partyLinks', []);
	function client(name: string, status: ClientStatus, labels: LabelId[] = []) {
		const id = newId<PartyId>();
		db.table('parties').push({ ...person, id, displayName: name, archived: false, labels });
		db.table('partyRoles').push({ ...role, id: newId(), partyId: id, status });
		return id;
	}
	const session = { tenantId, tenant, can: (_permission: string) => true, hasModule: context.booked };
	return { api, session, db, tenantId, client, appointment, order, facet, region };
}

it('counts only active clients with no forthcoming visit and recomputes the selection after a change', async () => {
	const { api, session, db, tenantId, client, appointment, order, region } = directory();
	const anna = client('Anna', 'active', [region]);
	const berta = client('Berta', 'active');
	const clara = client('Clara', 'active', [region]);
	client('Dora', 'paused');
	client('Eva', 'hospital');
	client('Fiona', 'ended');
	client('Gina', 'inquiry');
	const tomorrow = new Date(Date.now() + 86400000).toISOString();
	const open = {
		...appointment,
		id: newId<typeof appointment.id>(),
		tenantId,
		partyId: clara,
		start: tomorrow,
		status: 'planned' as const,
		assigneeId: null,
	};
	const visits = db.table('appointments');
	visits.push(
		open,
		{ ...open, id: newId(), partyId: anna, start: new Date(Date.now() - 86400000).toISOString() },
		{ ...open, id: newId(), partyId: berta, status: 'cancelled' },
	);
	const patients = vi.spyOn(api.patientFacets, 'list');
	const sync: { lastSyncedAt: Date | null } = { lastSyncedAt: null };
	const model = new ClientsModel({ api, session, sync, changes: db });
	await model.resource.reload();
	expect(patients).not.toHaveBeenCalled();
	expect(model.resource.status).toBe('ready');
	model.withoutNextVisit = true;
	const names = () => model.rows.map((row) => row.client.name);
	expect(names()).toEqual(['Anna', 'Berta']);
	model.status = 'ended';
	expect(names()).toEqual([]);
	model.status = 'active';
	model.labels = [region];
	expect(names()).toEqual(['Anna']);
	model.search = 'berta';
	expect(model.unplanned).toHaveLength(0);
	model.search = '';
	visits.push({ ...open, id: newId(), partyId: anna });
	await model.resource.reload(true);
	expect(names()).toEqual([]);
	model.withoutNextVisit = false;
	expect(names()).toEqual(['Anna', 'Clara']);
	model.orderFilter = 'missing';
	expect(model.reviews.size).toBe(0);
	model.insuranceOnly = true;
	expect(model.insuranceGaps.size).toBe(0);
	expect(names()).toEqual(['Anna', 'Clara']);
	expect(model.checksReady).toBe(false);
	sync.lastSyncedAt = new Date();
	// Simulate the first completed download. The two active clients have different coverage.

	const period = { ...order, validFrom: '2000-01-01', validUntil: '2099-12-31' };
	const orders = db.table('careOrders');
	// Feed a foreign row through the same repository predicate, independent of the demo's own tenant filter.
	orders.push(
		{ ...period, id: newId(), tenantId, partyId: anna },
		{ ...period, id: newId(), tenantId: newId<TenantId>(), partyId: clara },
	);
	vi.spyOn(api.careOrders, 'list').mockImplementation(async (where) => orders.filter(where ?? (() => true)));
	await model.resource.reload(true);
	expect(model.checksReady).toBe(true);
	expect(names()).toEqual(['Clara']);
	model.labels = [];
	model.status = 'current';
	expect(names()).toEqual(['Berta', 'Clara']);
	expect([...model.insuranceGaps.values()][0]).toEqual(['insuranceNumber', 'billingMode']);
	model.status = 'paused';
	expect(names()).toEqual([]);
	const booked = session.hasModule;
	session.hasModule = () => false;
	await model.resource.reload(true);
	expect(model.insuranceGaps.size).toBe(0);
	expect(model.checksReady).toBe(false);
	session.hasModule = booked;
	session.can = () => false;
	await model.resource.reload(true);
	expect(model.checksReady).toBe(false);
	expect(model.insuranceGaps.size).toBe(0);
	expect(model.reviews.size).toBe(0);
});

it('never reports a missing payer before directory access and a completed sync', async () => {
	const { api, session, db, tenantId, client, facet } = directory();
	const id = client('Mira', 'active');
	db.table('clientFacets').push({
		...facet,
		id: newId(),
		tenantId,
		partyId: id,
		billingMode: 'tiers_payant',
		insuranceNumber: 'TEST',
	});
	let contacts = false;
	session.can = (permission) => permission !== 'contacts.read' || contacts;
	const links = vi.spyOn(api.partyLinks, 'list');
	const model = new ClientsModel({ session, api, sync: null, changes: db });
	model.insuranceOnly = true;
	await model.resource.reload();
	expect(links).not.toHaveBeenCalled();
	expect(model.rows).toHaveLength(0);
	contacts = true;
	await model.resource.reload(true);
	expect(model.rows).toHaveLength(1);
	expect([...model.insuranceGaps.values()]).toEqual([['payer']]);
	contacts = false;
	await model.resource.reload(true);
	expect(model.rows).toHaveLength(0);
});
