import { orderWindow } from '@clinks/domain/care-order-window';
import { type CareOrder } from '@clinks/domain/care-services';
import type { PartyId } from '@clinks/domain/ids';
import { Resource } from '../../state/resource.svelte.ts';
import { TenantDay } from '../../state/tenant-day.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import type { WorkspaceApi } from '../../data/workspace-api.ts';

export type OrderContext = Pick<Workspace, 'changes'> & {
	readonly session: Pick<Workspace['session'], 'tenant' | 'can'>;
	readonly api: { readonly careOrders: Pick<WorkspaceApi['careOrders'], 'list' | 'create' | 'update'> };
};

/** The physician's orders of one client and their validity on the local day. */
export class CareOrders {
	readonly day: TenantDay;
	readonly resource: Resource<{ orders: CareOrder[] }>;
	#workspace: OrderContext;
	#partyId: PartyId;

	constructor(workspace: OrderContext, partyId: PartyId) {
		this.#workspace = workspace;
		this.#partyId = partyId;
		this.day = new TenantDay(workspace.session);
		this.resource = new Resource(workspace.changes, ['careOrders'], async () => ({
			orders: await workspace.api.careOrders.list((row) => row.partyId === partyId),
		}));
	}

	connect() {
		const stopClock = this.day.connect();
		const stopData = this.resource.connect();
		return () => {
			stopData();
			stopClock();
		};
	}

	readonly current = $derived.by(() => orderWindow(this.resource.data?.orders ?? [], this.#partyId, this.day.value));

	get canWrite() {
		return this.#workspace.session.can('spitex.write');
	}

	save(order: CareOrder | null, input: CareOrderInput) {
		const { api } = this.#workspace;
		return order
			? api.careOrders.update(order.id, order.revision, input)
			: api.careOrders.create({ ...input, partyId: this.#partyId, referrerPartyId: null });
	}
}

export type CareOrderInput = Pick<
	CareOrder,
	'doctor' | 'diagnoses' | 'validFrom' | 'validUntil' | 'assessedOn' | 'items'
>;
