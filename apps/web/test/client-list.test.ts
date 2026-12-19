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
	const api = {
		appointments: { list: async (filter: (visit: typeof open) => boolean) => visits.filter(filter) },
		labelGroups: { list: async () => [] },
		labels: { list: async () => [{ id: region, groupId: 'region' }] },
	};
	const model = new ClientsModel({ api } as unknown as Workspace);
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
});
