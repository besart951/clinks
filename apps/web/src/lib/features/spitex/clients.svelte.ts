import { CareOrders } from '../care/care-services.svelte.ts';
import { billingLink, clientInsurance, linkedPayers, type InsuranceField } from '@clinks/domain/client-insurance';
import type { TenantId } from '@clinks/domain/ids';
import { orderReview, type OrderReview } from '@clinks/domain/care-order-window';
import type { CareOrder } from '@clinks/domain/care-services';
import { canSeeFacet } from '@clinks/domain/party-facets';
import { TenantDay } from '../../state/tenant-day.svelte.ts';
import { today, toCalendarDate } from '@clinks/domain/dates';
import type { LabelId, PartyId } from '@clinks/domain/ids';
import type { Appointment } from '@clinks/domain/appointments';
import type { TimeEntry, VisitNeed } from '@clinks/domain/care';
import type { ClinicalNote } from '@clinks/domain/physio';
import { clientStatusOf, partiesWithRole, setClientStatus } from '../contacts/contact-roles.ts';
import { loadLabelCatalog, type LabelCatalog } from '../contacts/contact-labels.ts';
import { matchesLabels } from '@clinks/domain/contact-labels';
import type { ClientStatus } from '@clinks/domain/client-status';
import { byPartyName, loadPartyView, sessionRoleCheck, partyTableNames, type PartyView } from '../../data/parties.ts';
import type { FieldEdit } from '../contacts/contact-fields.ts';
import { savePatientField } from '../physio/patient-fields.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';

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
async function payerIndex(workspace: Workspace, tenantId: TenantId | null | undefined) {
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
	readonly #workspace: Workspace;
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

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
		this.#today = new TenantDay(workspace.session);
		this.resource = new Resource(
			workspace.db,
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
				const rows = clients.map((client): ClientRow => {
					const own = visits
						.filter((visit) => visit.partyId === client.id)
						.sort((left, right) => left.start.localeCompare(right.start));
					return {
						client,
						status: clientStatusOf(client),
						next: own.find((visit) => visit.start >= now) ?? null,
						perWeek: own.filter((visit) => visit.start >= weekAgo && visit.start < now).length,
						weekdays: visitWeekdays(own.filter((visit) => visit.start >= weekAgo && visit.start < now)),
					};
				});
				const orders = new Map<PartyId, CareOrder[]>();
				for (const order of periods) {
					const group = orders.get(order.partyId);
					if (group) group.push(order);
					else orders.set(order.partyId, [order]);
				}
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

/** A client's file: care documentation and visits. */
export class ClientFileModel {
	readonly orders: CareOrders;
	readonly resource: Resource<{
		client: PartyView;
		status: ClientStatus;
		visits: Appointment[];
		notes: ClinicalNote[];
		needs: VisitNeed[];
	}>;
	draft = $state({ subjective: '', objective: '', assessment: '', plan: '' });
	busy = $state(false);
	#workspace: Workspace;
	#id: PartyId;

	constructor(workspace: Workspace, id: PartyId) {
		this.#workspace = workspace;
		this.#id = id;
		this.orders = new CareOrders(workspace, id);
		this.resource = new Resource(
			workspace.db,
			[...partyTableNames, 'appointments', 'notes', 'visitNeeds'],
			async () => {
				const [client, visits, notes, needs] = await Promise.all([
					loadPartyView(workspace, id),
					workspace.api.appointments.list((row) => row.partyId === id),
					workspace.api.spitexNotes.list((row) => row.partyId === id && row.kind === 'spitex'),
					workspace.api.visitNeeds.list((row) => row.partyId === id && !row.retired),
				]);
				return {
					client,
					status: clientStatusOf(client),
					needs,
					visits: visits.sort((left, right) => right.start.localeCompare(left.start)),
					notes: notes.sort(
						(left, right) => right.date.localeCompare(left.date) || right.createdAt.localeCompare(left.createdAt),
					),
				};
			},
		);
	}

	/** Sets the status on the client role; nothing to set for a party that is not (or no longer) a client. */
	setStatus(status: ClientStatus) {
		return setClientStatus(this.#workspace, this.#id, status);
	}

	/** Saves one master-data or insurance row: on the client's own record or on the party. */
	saveField(client: PartyView, edit: FieldEdit) {
		return savePatientField(this.#workspace, client, 'client', edit);
	}

	async addNote(): Promise<boolean> {
		if (!Object.values(this.draft).some((value) => value.trim())) return false;
		this.busy = true;
		const result = await this.#workspace.run(
			() =>
				this.#workspace.api.spitexNotes.create({
					kind: 'spitex',
					partyId: this.#id,
					appointmentId: null,
					date: today(),
					authorId: this.#workspace.session.user!.id,
					...$state.snapshot(this.draft),
				}),
			{ success: 'ui.ws.spitex.note_saved' },
		);
		if (result) this.draft = { subjective: '', objective: '', assessment: '', plan: '' };
		this.busy = false;
		return result !== null;
	}
}

/** Weekly time tracking per person, compared with the planned visit time. */
export class TimeTrackingModel {
	readonly resource: Resource<{ entries: TimeEntry[]; visits: Appointment[] }>;
	date = $state(today());
	minutes = $state(480);
	description = $state('');
	#workspace: Workspace;

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
		this.resource = new Resource(workspace.db, ['timeEntries', 'appointments'], async () => {
			const since = new Date(Date.now() - 21 * 86_400_000).toISOString();
			const [entries, visits] = await Promise.all([
				workspace.api.timeEntries.list(),
				workspace.api.appointments.list(
					(row) => row.kind === 'spitex' && row.start >= since && row.status !== 'cancelled',
				),
			]);
			return { entries: entries.sort((left, right) => right.date.localeCompare(left.date)), visits };
		});
	}

	plannedMinutes(userId: string, date: string) {
		return (this.resource.data?.visits ?? [])
			.filter((visit) => visit.assigneeId === userId && toCalendarDate(visit.start) === date)
			.reduce((sum, visit) => sum + (new Date(visit.end).getTime() - new Date(visit.start).getTime()) / 60_000, 0);
	}

	async add() {
		const userId = this.#workspace.session.user!.id;
		const result = await this.#workspace.run(
			() =>
				this.#workspace.api.timeEntries.create({
					userId,
					appointmentId: null,
					date: this.date,
					minutes: Number(this.minutes),
					description: this.description,
				}),
			{ success: 'ui.ws.spitex.time_saved' },
		);
		if (result) this.description = '';
	}

	async remove(entry: TimeEntry) {
		const api = this.#workspace.api.timeEntries;
		await this.#workspace.run(() => api.remove(entry.id), {
			success: 'ui.ws.spitex.time_deleted',
			undo: () => api.restore(entry),
		});
	}
}
