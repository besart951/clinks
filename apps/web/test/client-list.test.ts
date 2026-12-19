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
			aggregate: { roles: [{ role: 'client', status }] },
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
	const session = { can: () => true, tenantId: 'test', tenant: { timeZone: 'Europe/Zurich' } };
	const sync: { lastSyncedAt: Date | null } = { lastSyncedAt: null };
	const api = {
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
	expect(model.ordersReady).toBe(false);
	sync.lastSyncedAt = new Date();
	// Simulate the first completed download. The two active clients have different coverage.
	orders.push(
		{ id: 'own', tenantId: 'test', partyId: 'Anna', validFrom: '2000-01-01', validUntil: '2099-12-31' },
		{ id: 'foreign', tenantId: 'other', partyId: 'Clara', validFrom: '2000-01-01', validUntil: '2099-12-31' },
	);
	await model.resource.reload(true);
	expect(model.ordersReady).toBe(true);
	expect(names()).toEqual(['Clara']);
	model.labels = [];
	model.status = 'current';
	expect(names()).toEqual(['Berta', 'Clara']);
	model.status = 'paused';
	expect(names()).toEqual([]);
	session.can = () => false;
	await model.resource.reload(true);
	expect(model.ordersReady).toBe(false);
	expect(model.reviews.size).toBe(0);
});
