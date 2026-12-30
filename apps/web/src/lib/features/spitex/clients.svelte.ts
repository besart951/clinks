import type { Appointment } from '@clinks/domain/appointments';
import { orderReview, type OrderReview } from '@clinks/domain/care-order-window';
import type { CareOrder } from '@clinks/domain/care-services';
import { billingLink, clientInsurance, linkedPayers, type InsuranceField } from '@clinks/domain/client-insurance';
import type { ClientStatus } from '@clinks/domain/client-status';
import { matchesLabels } from '@clinks/domain/contact-labels';
import type { LabelId, PartyId, TenantId } from '@clinks/domain/ids';
import { canSeeFacet } from '@clinks/domain/party-facets';
import type { PartyReader } from '../../data/parties/directory.ts';
import { byPartyName, partyTableNames, sessionRoleCheck, type PartyView } from '../../data/parties/directory.ts';
import type { ListQueries } from '../../data/workspace-api.ts';
import { Resource } from '../../state/resource.svelte.ts';
import { TenantDay } from '../../state/tenant-day.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { loadLabelCatalog, type LabelCatalog } from '../contacts/contact-labels.ts';
import { clientStatusOf, partiesWithRole } from '../contacts/contact-roles.ts';

type ClientsContext = PartyReader &
	Pick<Workspace, 'changes'> & {
		readonly api: ListQueries<'appointments' | 'careOrders' | 'labelGroups' | 'labels' | 'partyLinks'>;
		readonly session: Pick<Workspace['session'], 'tenant' | 'tenantId'>;
		readonly sync: Pick<NonNullable<Workspace['sync']>, 'lastSyncedAt'> | null;
	};

/** Which weekdays (Monday first) had a visit, for the dot pattern in the client list. */
export function visitWeekdays(visits: Appointment[]): boolean[] {
	const days = Array.from({ length: 7 }, () => false);
	for (const visit of visits) days[(new Date(visit.start).getDay() + 6) % 7] = true;
	return days;
}

export interface ClientRow {
	client: PartyView;
	status: ClientStatus;
	next: Appointment | null;
	perWeek: number;
	weekdays: boolean[];
}

export const orderFilters = ['all', 'expiring', 'expired', 'missing'] as const;
export type OrderFilter = (typeof orderFilters)[number];

/** Both unscoped directory links and client links are needed for a reliable negative result. */
async function payerIndex(workspace: ClientsContext, tenantId: TenantId | null | undefined) {
	if (!tenantId || !canSeeFacet('client', sessionRoleCheck(workspace)) || !workspace.session.can('contacts.read'))
		return null;
	const links = await workspace.api.partyLinks.list((link) => billingLink(link, tenantId));
	const targets = new Set(links.map((link) => link.linkedPartyId));
	if (!targets.size) return new Set<PartyId>();
	const active = await workspace.api.parties.list(
		(party) => party.tenantId === tenantId && !party.archived && targets.has(party.id),
	);
	return linkedPayers(links, new Set(active.map((party) => party.id)));
}

export class ClientsModel {
	insuranceOnly = $state(false);
	readonly #workspace: ClientsContext;
	readonly #today: TenantDay;
	orderFilter = $state<OrderFilter>('all');
	readonly resource: Resource<{
		rows: ClientRow[];
		catalog: LabelCatalog;
		orders: Map<PartyId, CareOrder[]>;
		payers: Set<PartyId> | null;
		tenantId: Workspace['session']['tenantId'];
	}>;
	search = $state('');
	/** One status, or `current` for everyone but the ended clients. */
	status = $state<ClientStatus | 'current'>('current');
	/** Only clients with these labels, e.g. a region. */
	labels = $state<LabelId[]>([]);
	withoutNextVisit = $state(false);

	constructor(workspace: ClientsContext) {
		this.#workspace = workspace;
		this.#today = new TenantDay(workspace.session);
		this.resource = new Resource(
			workspace.changes,
			[...partyTableNames, 'appointments', 'labelGroups', 'labels', 'partyLinks', 'careOrders'],
			async () => {
				const { tenantId } = workspace.session;
				const [clients, visits, catalog, payers, periods] = await Promise.all([
					partiesWithRole(workspace, 'client'),
					workspace.api.appointments.list((row) => row.kind === 'spitex' && row.status !== 'cancelled'),
					loadLabelCatalog(workspace),
					payerIndex(workspace, tenantId),
					canSeeFacet('client', sessionRoleCheck(workspace)) && tenantId
						? workspace.api.careOrders.list((o) => o.tenantId === tenantId)
						: [],
				]);
				const now = new Date().toISOString();
				const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
				const byClient = Map.groupBy(visits, (row) => row.partyId);
				const rows = clients.map((client): ClientRow => {
					const own = (byClient.get(client.id) ?? []).toSorted((left, right) => left.start.localeCompare(right.start));
					const lastWeek = own.filter((visit) => visit.start >= weekAgo && visit.start < now);
					return {
						client,
						status: clientStatusOf(client),
						next: own.find((visit) => visit.start >= now) ?? null,
						perWeek: lastWeek.length,
						weekdays: visitWeekdays(lastWeek),
					};
				});
				const orders = Map.groupBy(periods, (order) => order.partyId);
				return { rows, catalog, orders, payers, tenantId };
			},
		);
	}

	connect() {
		const stopClock = this.#today.connect();
		const stopData = this.resource.connect();
		return () => {
			stopData();
			stopClock();
		};
	}

	get checksReady() {
		const { session, sync } = this.#workspace;
		return (
			!!session.tenantId &&
			canSeeFacet('client', sessionRoleCheck(this.#workspace)) &&
			this.resource.status === 'ready' &&
			this.resource.data?.tenantId === session.tenantId &&
			(!sync || !!sync.lastSyncedAt)
		);
	}

	/** Evaluate only when the filter is requested. Do not classify a partial sync. */
	readonly reviews = $derived.by(() => {
		const output = new Map<PartyId, OrderReview>();
		const data = this.resource.data;
		if (this.orderFilter === 'all' || !data || !this.checksReady) return output;
		for (const { client, status } of data.rows) {
			if (status !== 'active') continue;
			const item = orderReview(data.orders.get(client.id) ?? [], client.id, this.#today.value);
			if (item?.kind === this.orderFilter) output.set(client.id, item);
		}
		return output;
	});

	readonly insuranceGaps = $derived.by(() => {
		const gaps = new Map<PartyId, InsuranceField[]>();
		const data = this.resource.data;
		if (!this.insuranceOnly || !this.checksReady || !data) return gaps;
		const payers = this.#workspace.session.can('contacts.read') ? data.payers : null;
		for (const { client } of data.rows) {
			const known = payers?.has(client.id) ?? null;
			const fields = clientInsurance(client.aggregate.facets.client, known)
				.filter((item) => !item.complete)
				.map((item) => item.key);
			if (fields.length) gaps.set(client.id, fields);
		}
		return gaps;
	});

	get catalog(): LabelCatalog | null {
		return this.resource.data?.catalog ?? null;
	}

	readonly #matching = $derived.by(() => {
		const query = this.search.trim().toLowerCase();
		const filtered = this.orderFilter !== 'all' && this.checksReady;
		const orderEnd = (row: ClientRow) => this.reviews.get(row.client.id)?.status.order?.validUntil ?? '';
		const byId = this.catalog?.byId;
		const groupOf = (id: LabelId) => byId?.get(id)?.groupId;
		return (this.resource.data?.rows ?? [])
			.filter(
				(row) =>
					(!filtered || this.reviews.has(row.client.id)) &&
					(!this.insuranceOnly || !this.checksReady || this.insuranceGaps.has(row.client.id)) &&
					(this.status === 'current' ? row.status !== 'ended' : row.status === this.status) &&
					(this.labels.length === 0 || matchesLabels(row.client.party.labels, this.labels, groupOf)) &&
					(!query || `${row.client.name} ${row.client.care.address?.city ?? ''}`.toLowerCase().includes(query)),
			)
			.sort(
				(left, right) =>
					(filtered ? orderEnd(left).localeCompare(orderEnd(right)) : 0) || byPartyName(left.client, right.client),
			);
	});

	readonly unplanned = $derived(this.#matching.filter((row) => row.status === 'active' && row.next === null));

	get rows(): ClientRow[] {
		return this.withoutNextVisit ? this.unplanned : this.#matching;
	}
}
