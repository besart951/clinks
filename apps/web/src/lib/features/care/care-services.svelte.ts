import { monthBudget } from '@clinks/domain/care-budget';
import {
	billableMinutes,
	klvCategories,
	klvHourlyRates,
	monthSummary,
	needsReason,
	orderOn,
	type CareMonth,
	type CareOrder,
	type CareOrderItem,
	type ClientMonth,
	type KlvCategory,
	type VisitService,
} from '@clinks/domain/care-services';
import { addMonths, startOfMonth } from '@clinks/domain/dates';
import { missingVisitServices } from '@clinks/domain/missing-services';
import { calendarDateIn, calendarDatesIn } from '@clinks/domain/spitex-release';
import type { AppointmentId, PartyId } from '@clinks/domain/ids';
import type { Party } from '@clinks/domain/party';
import type { Appointment } from '@clinks/domain/appointments';
import type { CalendarDate } from '@clinks/domain/records';
import { TenantDay, tenantZone } from '../../state/tenant-day.svelte.ts';
import { orderWindow } from '@clinks/domain/care-order-window';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';

type CareWorkspace = Pick<Workspace, 'api' | 'db'> & { session: Pick<Workspace['session'], 'tenant' | 'user'> };
/** One zone for the monthly overview and all visit records, including reports. */
export function careTimeZone(workspace: Pick<CareWorkspace, 'session'>): string {
	return tenantZone(workspace.session);
}

/** The labels of the KLV categories, for every screen that shows them. */
export const klvCategoryLabels = {
	a: 'ui.ws.care.category_a',
	b: 'ui.ws.care.category_b',
	c: 'ui.ws.care.category_c',
} as const satisfies Record<KlvCategory, string>;

/** «24.4» hours from minutes: easier to read than «1465 min». */
export function careHours(locale: string, minutes: number): string {
	return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(minutes / 60);
}

/** Minutes are recorded in steps of five, as they are billed. */
export const minuteStep = 5;

type CareData = { orders: CareOrder[]; services: VisitService[]; months: CareMonth[] };

const careTables = ['careOrders', 'visitServices', 'careMonths'] as const;

function loadCare(workspace: CareWorkspace, partyId?: PartyId): Promise<CareData> {
	const { api } = workspace;
	const ofParty = <Row extends { partyId: PartyId }>(row: Row) => !partyId || row.partyId === partyId;
	return Promise.all([
		api.careOrders.list(ofParty),
		api.visitServices.list(ofParty),
		api.careMonths.list(ofParty),
	]).then(([orders, services, months]) => ({ orders, services, months }));
}

/** A line of the visit's checklist: an item of the order, or a service recorded outside it. */
export type ChecklistLine = {
	key: string;
	category: KlvCategory;
	activity: string;
	outsideOrder: boolean;
	service: VisitService | null;
};

/** What a staff member records on one visit: the order's items, ticked and timed, and what was done beyond them. */
export class VisitServices {
	readonly resource: Resource<CareData>;
	busy = $state(false);
	error = $state('');
	#workspace: CareWorkspace;
	#visit: Appointment;

	constructor(workspace: CareWorkspace, visit: Appointment) {
		this.#workspace = workspace;
		this.#visit = visit;
		this.resource = new Resource(workspace.db, careTables, () => loadCare(workspace, visit.partyId ?? ('' as PartyId)));
	}

	get #date(): CalendarDate {
		return calendarDateIn(this.#visit.start, careTimeZone(this.#workspace));
	}

	get order(): CareOrder | null {
		const partyId = this.#visit.partyId;
		return partyId ? (orderOn(this.resource.data?.orders ?? [], partyId, this.#date) ?? null) : null;
	}

	get services(): VisitService[] {
		return (this.resource.data?.services ?? []).filter((service) => service.appointmentId === this.#visit.id);
	}

	/** The month of the visit is closed: nothing can be changed any more. */
	get locked(): boolean {
		const month = startOfMonth(this.#date);
		return (this.resource.data?.months ?? []).some((row) => row.partyId === this.#visit.partyId && row.month === month);
	}

	get lines(): ChecklistLine[] {
		const services = this.services;
		const fromOrder = (this.order?.items ?? []).map((item: CareOrderItem) => ({
			key: item.id,
			category: item.category,
			activity: item.activity,
			outsideOrder: false,
			service:
				services.find((s) => !s.outsideOrder && s.category === item.category && s.activity === item.activity) ?? null,
		}));
		const outside = services
			.filter((s) => s.outsideOrder || !fromOrder.some((line) => line.service?.id === s.id))
			.map((service) => ({
				key: service.id,
				category: service.category,
				activity: service.activity,
				outsideOrder: true,
				service,
			}));
		return [...fromOrder, ...outside];
	}

	/** Minutes per category as billed for this visit (in units of five, at least ten). */
	get billed(): Record<KlvCategory, number> {
		const minutes = { a: 0, b: 0, c: 0 };
		for (const service of this.services) minutes[service.category] += service.minutes;
		for (const category of klvCategories) minutes[category] = billableMinutes(minutes[category]);
		return minutes;
	}

	get total(): number {
		return this.services.reduce((sum, service) => sum + service.minutes, 0);
	}

	/** Tick a line with ten minutes, or untick it. */
	toggle(line: ChecklistLine) {
		return line.service ? this.#run(() => this.#remove(line.service!)) : this.setMinutes(line, 10);
	}

	setMinutes(line: Pick<ChecklistLine, 'category' | 'activity' | 'outsideOrder' | 'service'>, minutes: number) {
		const value = Math.round(minutes / minuteStep) * minuteStep;
		return this.#run(async () => {
			if (value <= 0) return line.service ? this.#remove(line.service) : undefined;
			if (line.service) {
				await this.#workspace.api.visitServices.update(line.service.id, line.service.revision, { minutes: value });
				return;
			}
			const userId = this.#workspace.session.user?.id;
			if (!userId || !this.#visit.partyId) return;
			await this.#workspace.api.visitServices.create({
				appointmentId: this.#visit.id as AppointmentId,
				partyId: this.#visit.partyId,
				userId,
				category: line.category,
				activity: line.activity,
				minutes: value,
				outsideOrder: line.outsideOrder,
			});
		});
	}

	addOutside(category: KlvCategory, activity: string, minutes: number) {
		return this.setMinutes({ category, activity: activity.trim(), outsideOrder: true, service: null }, minutes);
	}

	#remove(service: VisitService) {
		return this.#workspace.api.visitServices.remove(service.id);
	}

	async #run(action: () => Promise<unknown>) {
		this.busy = true;
		this.error = '';
		try {
			await action();
			// The steppers stay locked until the list shows the write: the next step builds on its minutes and revision.
			await this.resource.reload(true);
		} catch (e) {
			this.error = e instanceof Error ? e.message : String(e);
		} finally {
			this.busy = false;
		}
	}
}

/** A client's month in the planner's overview. */
export type ClientMonthRow = ClientMonth & {
	month: CalendarDate;
	budget: ReturnType<typeof monthBudget>;
	name: string;
	closed: CareMonth | null;
	needsReason: boolean;
};

/** Spitex › Leistungen: a month of recorded services against the orders, closed per client. */
export class CareMonths {
	readonly resource: Resource<CareData & { visits: Appointment[]; parties: Party[] }>;
	month = $state<CalendarDate>('');
	#workspace: CareWorkspace;

	constructor(workspace: CareWorkspace) {
		this.#workspace = workspace;
		this.month = startOfMonth(calendarDateIn(new Date().toISOString(), careTimeZone(workspace)));
		this.resource = new Resource(workspace.db, [...careTables, 'appointments', 'parties'], async () => {
			const [care, visits, parties] = await Promise.all([
				loadCare(workspace),
				workspace.api.appointments.list((row) => row.kind === 'spitex'),
				workspace.api.parties.list(),
			]);
			return { ...care, visits, parties };
		});
	}

	shift(months: number) {
		this.month = addMonths(this.month, months);
	}

	readonly rows = $derived.by((): ClientMonthRow[] => {
		const data = this.resource.data;
		if (!data) return [];
		const date = calendarDatesIn(careTimeZone(this.#workspace));
		const dates = new Map(data.visits.map((visit) => [visit.id, date(visit.start)]));
		const names = new Map(data.parties.map((party) => [party.id, party.displayName]));
		return monthSummary(data.orders, data.services, dates, this.month)
			.map((row) => ({
				...row,
				month: this.month,
				name: names.get(row.partyId) ?? '',
				closed: data.months.find((m) => m.partyId === row.partyId && m.month === this.month) ?? null,
				needsReason: needsReason(row),
				budget: monthBudget(row),
			}))
			.sort((a, b) => a.name.localeCompare(b.name));
	});

	/** Minutes and what the insurance pays, per category, over all clients of the month. */
	get totals(): { category: KlvCategory; minutes: number; amount: number }[] {
		const rows = this.rows;
		return klvCategories.map((category) => {
			const minutes = rows.reduce((sum, row) => sum + row.recorded[category], 0);
			return { category, minutes, amount: Math.round((minutes * klvHourlyRates[category]) / 60) };
		});
	}

	get open(): number {
		return this.rows.filter((row) => !row.closed).length;
	}

	/** Include clients with no recorded services at all, even when the billing table is empty. */
	readonly missing = $derived.by(() => {
		const data = this.resource.data;
		const tenantId = this.#workspace.session.tenant?.id;
		if (!data || !tenantId) return [];
		const scope = { tenantId, month: this.month, timeZone: careTimeZone(this.#workspace) };
		const names = new Map(
			data.parties.filter((party) => party.tenantId === tenantId).map((party) => [party.id, party.displayName]),
		);
		const closed = new Set(
			data.months.filter((row) => row.tenantId === tenantId && row.month === this.month).map((row) => row.partyId),
		);
		return missingVisitServices(scope, data.visits, data.services).flatMap(({ visit, partyId, category }) => {
			const client = names.get(partyId);
			return client ? [{ visit, client, category, closed: closed.has(partyId) }] : [];
		});
	});

	close(row: ClientMonthRow, reason: string) {
		return this.#workspace.api.careMonths.create({
			partyId: row.partyId,
			month: this.month,
			reason: reason.trim(),
			releasedBy: null,
			releasedAt: null,
		});
	}

	/**
	 * Several clients in one step; one reason serves those that deviate from their order. Each client's month is its
	 * own record, so they are saved side by side and the dialog waits for one round trip, not one per client.
	 */
	async closeAll(rows: ClientMonthRow[], reason: string) {
		await Promise.all(rows.map((row) => this.close(row, row.needsReason ? reason : '')));
	}

	reopen(row: ClientMonthRow) {
		return row.closed ? this.#workspace.api.careMonths.remove(row.closed.id) : Promise.resolve();
	}
}

/** The physician's orders of one client and their validity on the local day. */
export class CareOrders {
	readonly day: TenantDay;
	readonly resource: Resource<CareData>;
	#workspace: Workspace;
	#partyId: PartyId;

	constructor(workspace: Workspace, partyId: PartyId) {
		this.#workspace = workspace;
		this.#partyId = partyId;
		this.day = new TenantDay(workspace.session);
		this.resource = new Resource(workspace.db, careTables, () => loadCare(workspace, partyId));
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
