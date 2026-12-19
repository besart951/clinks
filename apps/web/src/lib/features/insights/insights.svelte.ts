import { addDays, isoWeek } from '@clinks/domain/dates';
import { revenueByClient } from '@clinks/domain/client-revenue';
import { currentDirectory, revenueDirectory, type RevenueDirectory } from './revenue-directory.ts';
import { reportNames } from '../report-names.ts';
import type { PartyId, UserId } from '@clinks/domain/ids';
import {
	change,
	monthlyRevenue,
	revenueRange,
	overdue,
	periodRange,
	receivablesByAge,
	revenue,
	revenueSeries,
	shiftPeriod,
	unbilled,
	utilization,
	type InsightPeriod,
	type PeriodRange,
	type ReceivableBucket,
} from '@clinks/domain/insights';
import type { Appointment } from '@clinks/domain/appointments';
import type { Invoice } from '@clinks/domain/invoices';
import type { CalendarDate } from '@clinks/domain/records';
import { unreachable } from '@clinks/domain/unreachable';
import { blockMinutes, type WorkBlock } from '@clinks/domain/work-time';
import type { Person } from '../../data/workspace-api.ts';
import { xlsxWorkbook } from '../export/xlsx.ts';
import { TenantDay } from '../../state/tenant-day.svelte.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';

export const receivableLabels = {
	up_to_30: 'ui.ws.insights.bucket_recent',
	up_to_60: 'ui.ws.insights.bucket_month',
	over_60: 'ui.ws.insights.bucket_older',
} as const satisfies Record<ReceivableBucket, string>;

export const periodLabels = {
	week: 'ui.ws.insights.period_week',
	month: 'ui.ws.insights.period_month',
	quarter: 'ui.ws.insights.period_quarter',
	year: 'ui.ws.insights.period_year',
} as const satisfies Record<InsightPeriod, string>;

type InsightData = {
	invoices: Invoice[];
	appointments: Appointment[];
	blocks: WorkBlock[];
	people: Person[];
	directory: RevenueDirectory;
};

/**
 * Auswertungen: how the period goes for the management, from invoices, appointments and working time. Every
 * figure is worked out by the pure rules in `@clinks/domain/insights`; this class only loads and picks the period.
 */
export class Insights {
	readonly resource: Resource<InsightData>;
	readonly day: TenantDay;
	kind = $state<InsightPeriod>('month');
	anchor = $state<CalendarDate | null>(null);
	#workspace: Workspace;

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
		this.day = new TenantDay(workspace.session);
		const { api } = workspace;

		this.resource = new Resource(
			workspace.db,
			['invoices', 'appointments', 'workBlocks', 'parties', 'partyRoles', 'users', 'memberships', 'roles'],
			async () => {
				const [invoices, appointments, blocks, people, directory] = await Promise.all([
					api.invoices.list(),
					this.showsAppointments ? api.appointments.list() : [],
					this.showsTeam ? api.workBlocks.list() : Promise.resolve([]),
					this.showsTeam ? api.people() : Promise.resolve([]),
					revenueDirectory(workspace),
				]);
				return { invoices, appointments, blocks, people, directory };
			},
		);
	}

	get showsAppointments() {
		return this.#workspace.session.hasModule('calendar') && this.#workspace.session.can('calendar.read');
	}
	get showsTeam() {
		return this.showsAppointments && this.#workspace.session.can('time.approve');
	}

	get range(): PeriodRange {
		return periodRange(this.kind, this.anchor ?? this.day.value);
	}

	shift(steps: number) {
		this.anchor = shiftPeriod(this.range, steps).from;
	}

	get #invoices() {
		return this.resource.data?.invoices ?? [];
	}

	get revenue() {
		if (this.kind === 'month') {
			const comparison = monthlyRevenue(this.#invoices, this.range.from, this.day.value);
			return { current: comparison.current, change: null, comparison };
		}
		const current = revenue(this.#invoices, this.range);
		return { current, change: change(current, revenue(this.#invoices, shiftPeriod(this.range, -1))), comparison: null };
	}

	get series() {
		return revenueSeries(this.#invoices, revenueRange(this.range, this.day.value), 6);
	}

	get receivables() {
		return receivablesByAge(this.#invoices, this.day.value);
	}

	get #directory() {
		return currentDirectory(this.#workspace, this.resource.data?.directory);
	}

	get clientRevenue() {
		const directory = this.#directory;
		const clients = directory?.clients ?? new Set<PartyId>();
		const unknown = this.#t('ui.ws.insights.unassigned');
		const names = reportNames(
			[...clients].map((id) => ({ id, name: directory?.names.get(id) ?? unknown })),
			unknown,
		);
		const range = revenueRange(this.range, this.day.value);
		return revenueByClient(this.#invoices, range, {
			clients,
			appointments: this.showsAppointments ? (this.resource.data?.appointments ?? []) : [],
		}).map((group) => ({ ...group, name: group.partyId ? (names.get(group.partyId) ?? unknown) : unknown }));
	}

	get overdue() {
		const names = this.#directory?.names;
		return overdue(this.#invoices, this.day.value).map((row) => ({
			...row,
			name: names?.get(row.invoice.partyId) ?? '',
		}));
	}

	get unbilled() {
		return unbilled(this.resource.data?.appointments ?? [], new Date());
	}

	/** Care time against worked time for the team; only people who belong to the workspace. */
	get utilization() {
		const data = this.resource.data;
		if (!data || !this.showsTeam) return [];
		const worked = new Map<UserId, number>();
		const now = new Date().toISOString();
		for (const block of data.blocks)
			if (block.kind === 'work' && block.date >= this.range.from && block.date < this.range.to)
				worked.set(block.userId, (worked.get(block.userId) ?? 0) + blockMinutes(block, now));
		const people = new Map(data.people.map((p) => [p.id, p]));
		return utilization(data.appointments, worked, this.range, new Date())
			.filter((row) => people.has(row.userId))
			.map((row) => ({ ...row, person: people.get(row.userId)! }));
	}

	/** The period's label, e.g. «November 2026», «KW 49 · 2026» or «Q4 2026». */
	label(range = this.range): string {
		const { i18n } = this.#workspace;
		const t = this.#t;
		switch (range.kind) {
			case 'week':
				return t('ui.ws.insights.period_week_label', {
					from: i18n.format(range.from, { day: 'numeric', month: 'numeric' }),
					to: i18n.format(addDays(range.to, -1), { day: 'numeric', month: 'numeric', year: 'numeric' }),
				});
			case 'month':
				return i18n.format(range.from, { month: 'long', year: 'numeric' });
			case 'quarter':
				return t('ui.ws.insights.period_quarter_label', {
					quarter: Math.floor(Number(range.from.slice(5, 7)) / 3) + 1,
					year: range.from.slice(0, 4),
				});
			case 'year':
				return range.from.slice(0, 4);
			default:
				return unreachable(range.kind);
		}
	}

	/** A short label for a bar: «Nov», «KW 49», «Q4», «2026». */
	shortLabel(range: PeriodRange): string {
		switch (range.kind) {
			case 'week':
				return this.#t('ui.ws.time.week', { number: isoWeek(range.from) });
			case 'month':
				return this.#workspace.i18n.format(range.from, { month: 'short' });
			case 'quarter':
				return `Q${Math.floor(Number(range.from.slice(5, 7)) / 3) + 1}`;
			case 'year':
				return range.from.slice(0, 4);
			default:
				return unreachable(range.kind);
		}
	}

	#t = (key: string, params?: Record<string, string | number>) => this.#workspace.t(key, params);

	/** The figures on screen as a workbook: revenue, receivables, overdue and, for approvers, utilization. */
	download() {
		const t = this.#t;
		const francs = (rappen: number) => rappen / 100;
		const sheets = [
			{
				name: t('ui.ws.insights.revenue_title'),
				columns: [
					{ label: t('ui.ws.insights.col_period'), width: 22 },
					{ label: t('ui.ws.insights.col_amount'), width: 14 },
				],
				rows: this.series.map((p) => [this.label(p.range), francs(p.amount)]),
			},
			{
				name: t('ui.ws.insights.receivables_title'),
				columns: [
					{ label: t('ui.ws.insights.col_age'), width: 18 },
					{ label: t('ui.ws.insights.col_count'), width: 10 },
					{ label: t('ui.ws.insights.col_amount'), width: 14 },
				],
				rows: this.receivables.map((b) => [t(receivableLabels[b.bucket]), b.count, francs(b.amount)]),
			},
			{
				name: t('ui.ws.insights.overdue_title'),
				columns: [
					{ label: t('ui.ws.insights.col_invoice'), width: 14 },
					{ label: t('ui.ws.insights.col_party'), width: 28 },
					{ label: t('ui.ws.insights.col_days'), width: 10 },
					{ label: t('ui.ws.insights.col_amount'), width: 14 },
				],
				rows: this.overdue.map((o) => [o.invoice.number, o.name, o.days, francs(o.balance)]),
			},
			...(this.showsTeam
				? [
						{
							name: t('ui.ws.insights.utilization_title'),
							columns: [
								{ label: t('ui.ws.insights.col_person'), width: 24 },
								{ label: t('ui.ws.insights.col_care'), width: 14 },
								{ label: t('ui.ws.insights.col_worked'), width: 14 },
								{ label: t('ui.ws.insights.col_ratio'), width: 12 },
							],
							rows: this.utilization.map((u) => [
								u.person.name,
								u.care / 60,
								u.worked / 60,
								u.ratio === null ? null : Math.round(u.ratio * 100),
							]),
						},
					]
				: []),
		];
		const name = `${t('ui.ws.insights.file')}-${this.range.from}.xlsx`;
		this.#workspace.platform.files.save(
			new Blob([xlsxWorkbook(sheets)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
			name,
		);
	}
}
