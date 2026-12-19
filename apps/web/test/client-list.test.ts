import { expect, it, vi } from 'vitest';
import type { ClientStatus } from '@clinks/domain/client-status';
import type { LabelId } from '@clinks/domain/ids';
import type { Workspace } from '../src/lib/workspace.svelte';
import { ClientsModel } from '../src/lib/features/spitex/clients.svelte';

const clientsWithRole = vi.hoisted(() => vi.fn());
vi.mock(import('../src/lib/features/contacts/contact-roles'), async (original) => ({
	...(await original()),
	partiesWithRole: clientsWithRole,
}));

it('counts only active clients with no forthcoming visit and recomputes the selection after a change', async () => {
	const region = 'seeland' as LabelId;
	function client(name: string, status: ClientStatus, labels: LabelId[] = []) {
		return {
			id: name,
			name,
			sortName: name,
			party: { labels },
			care: {},
			aggregate: { facets: {}, roles: [{ role: 'client', status }] },
		};
	}
	const clients = [
		client('Anna', 'active', [region]),
		client('Berta', 'active'),
		client('Clara', 'active', [region]),
		client('Dora', 'paused'),
		client('Eva', 'hospital'),
		client('Fiona', 'ended'),
		client('Gina', 'inquiry'),
	];
	clientsWithRole.mockResolvedValue(clients);
	const tomorrow = new Date(Date.now() + 86400000).toISOString();
	const open = { kind: 'spitex', partyId: 'Clara', start: tomorrow, status: 'planned', assigneeId: null };
	const visits = [
		open,
		{ ...open, partyId: 'Anna', start: new Date(Date.now() - 86400000).toISOString() },
		{ ...open, partyId: 'Berta', status: 'cancelled' },
	];
	const orders: { partyId: string; tenantId: string; validFrom: string; validUntil: string; id: string }[] = [];
	const session = { hasModule: () => true, can: () => true, tenantId: 'test', tenant: { timeZone: 'Europe/Zurich' } };
	const sync: { lastSyncedAt: Date | null } = { lastSyncedAt: null };
	const api = {
		partyLinks: { list: async () => [] },
		careOrders: { list: async (filter: (order: (typeof orders)[number]) => boolean) => orders.filter(filter) },
		appointments: { list: async (filter: (visit: typeof open) => boolean) => visits.filter(filter) },
		labelGroups: { list: async () => [] },
		labels: { list: async () => [{ id: region, groupId: 'region' }] },
	};
	const model = new ClientsModel({ api, session, sync } as unknown as Workspace);
	await model.resource.reload();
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
	visits.push({ ...open, partyId: 'Anna' });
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
	orders.push(
		{ id: 'own', tenantId: 'test', partyId: 'Anna', validFrom: '2000-01-01', validUntil: '2099-12-31' },
		{ id: 'foreign', tenantId: 'other', partyId: 'Clara', validFrom: '2000-01-01', validUntil: '2099-12-31' },
	);
	await model.resource.reload(true);
	expect(model.checksReady).toBe(true);
	expect(names()).toEqual(['Clara']);
	model.labels = [];
	model.status = 'current';
	expect(names()).toEqual(['Berta', 'Clara']);
	expect([...model.insuranceGaps.values()][0]).toEqual(['insuranceNumber', 'billingMode']);
	model.status = 'paused';
	expect(names()).toEqual([]);
	session.hasModule = () => false;
	await model.resource.reload(true);
	expect(model.insuranceGaps.size).toBe(0);
	expect(model.checksReady).toBe(false);
	session.hasModule = () => true;
	session.can = () => false;
	await model.resource.reload(true);
	expect(model.checksReady).toBe(false);
	expect(model.insuranceGaps.size).toBe(0);
	expect(model.reviews.size).toBe(0);
});

it('never reports a missing payer before directory access and a completed sync', async () => {
	clientsWithRole.mockResolvedValue([
		{
			id: 'client',
			name: 'Mira',
			party: { labels: [] },
			care: {},
			aggregate: {
				roles: [{ role: 'client', status: 'active' }],
				facets: { client: { billingMode: 'tiers_payant', insuranceNumber: 'TEST' } },
			},
		},
	]);
	let contacts = false;
	const session = {
		tenantId: 'tenant',
		tenant: { timeZone: 'Europe/Zurich' },
		hasModule: () => true,
		can: (permission: string) => permission !== 'contacts.read' || contacts,
	};
	const empty = { list: async () => [] };
	const links = vi.fn(async () => []);
	const api = {
		partyLinks: { list: links },
		appointments: empty,
		careOrders: empty,
		labelGroups: empty,
		labels: empty,
	};
	const model = new ClientsModel({ session, api } as unknown as Workspace);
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
