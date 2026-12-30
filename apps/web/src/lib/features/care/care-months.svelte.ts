import type { ListQueries, WorkspaceApi } from '../../data/workspace-api.ts';
import type { Appointment } from '@clinks/domain/appointments';
import { monthBudget } from '@clinks/domain/care-budget';
import {
	klvCategories,
	klvHourlyRates,
	monthSummary,
	needsReason,
	type CareMonth,
	type ClientMonth,
	type KlvCategory,
} from '@clinks/domain/care-services';
import { addMonths, startOfMonth } from '@clinks/domain/dates';
import { missingVisitServices } from '@clinks/domain/missing-services';
import type { Party } from '@clinks/domain/party';
import type { CalendarDate } from '@clinks/domain/records';
import { calendarDateIn, calendarDatesIn } from '@clinks/domain/zoned-day';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { careTables, careTimeZone, loadCare, type CareData, type CareReader } from './care-data.ts';

type MonthContext = CareReader & {
	readonly api: ListQueries<'appointments' | 'parties'> & {
		readonly careMonths: Pick<WorkspaceApi['careMonths'], 'create' | 'remove'>;
	};
	readonly session: Pick<Workspace['session'], 'tenant'>;
};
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
	#workspace: MonthContext;

	constructor(workspace: MonthContext) {
		this.#workspace = workspace;
		this.month = startOfMonth(calendarDateIn(new Date().toISOString(), careTimeZone(workspace)));
		this.resource = new Resource(workspace.changes, [...careTables, 'appointments', 'parties'], async () => {
			const [care, visits, parties] = await Promise.all([
				loadCare(workspace, 'all'),
				workspace.api.appointments.list((row) => row.kind === 'spitex'),
				workspace.api.parties.list(),
			]);
			return { ...care, visits, parties };
		});
	}

	shift(months: number) {
		this.month = addMonths(this.month, months);
	}

	// The billing table and both lists of missing records use the same names
	// and the same closed months, including clients without any recorded minutes.
	readonly clients = $derived.by(() => {
		const data = this.resource.data;
		const tenantId = this.#workspace.session.tenant?.id;
		if (!data || !tenantId) return null;
		const names = new Map(data.parties.filter((p) => p.tenantId === tenantId).map((p) => [p.id, p.displayName]));
		const closed = new Map(
			data.months.filter((m) => m.tenantId === tenantId && m.month === this.month).map((m) => [m.partyId, m]),
		);
		return { tenantId, names, closed };
	});

	readonly rows = $derived.by((): ClientMonthRow[] => {
		const data = this.resource.data;
		const clients = this.clients;
		if (!data || !clients) return [];
		const date = calendarDatesIn(careTimeZone(this.#workspace));
		const dates = new Map(data.visits.map((visit) => [visit.id, date(visit.start)]));

		return monthSummary(data.orders, data.services, dates, this.month)
			.map((row) => ({
				...row,
				month: this.month,
				name: clients.names.get(row.partyId) ?? '',
				closed: clients.closed.get(row.partyId) ?? null,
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
		const clients = this.clients;
		if (!data || !clients) return [];
		const { tenantId, names, closed } = clients;
		const scope = { tenantId, month: this.month, timeZone: careTimeZone(this.#workspace) };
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
