import type { UserId } from '@clinks/domain/ids';
import type { SwissCanton } from '@clinks/domain/swiss-holidays';
import type { CalendarDate } from '@clinks/domain/records';
import {
	defaultVacationTenths,
	monthPayroll,
	publicHolidays,
	monthTargetMinutes,
	vacationAccount,
	workAccountStart,
	yearLedger,
	type PayrollRow,
	type WorkAccount,
} from '@clinks/domain/work-time';
import type { Person } from '../../data/workspace-tables.ts';
import type { Workspace } from '../../workspace-context.ts';
import type { TimeTracking } from './time-tracking.svelte.ts';

type TimeAccountsContext = Pick<Workspace, 't'> & {
	readonly api: Pick<Workspace['api'], 'workAccounts'>;
	readonly platform: Pick<Workspace['platform'], 'files'>;
};

/** The groups of columns a payroll export can carry, in their order. */
export const payrollColumns = ['hours', 'absences', 'weekend', 'expenses'] as const;
export type PayrollColumn = (typeof payrollColumns)[number];

export type AccountInput = Pick<
	WorkAccount,
	| 'vacationTenths'
	| 'carryoverVacationTenths'
	| 'carryoverMinutes'
	| 'startsOn'
	| 'canton'
	| 'employedFrom'
	| 'employedUntil'
>;

/**
 * Zeitkonten: the caller's year (balance, vacation, holidays) and, for approvers, everyone's account and the
 * payroll export of a month. Reads the data the time tracking already loaded.
 */
export class TimeAccounts {
	/** The month the payroll export is about: the one before today by default. */
	exportMonth = $state<{ year: number; month: number }>({ year: 0, month: 0 });
	columns = $state<PayrollColumn[]>([...payrollColumns]);
	#model: TimeTracking;
	#workspace: TimeAccountsContext;

	constructor(model: TimeTracking, workspace: TimeAccountsContext) {
		this.#model = model;
		this.#workspace = workspace;
		const [year, month] = model.today.split('-').map(Number);
		this.exportMonth = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
	}

	get year() {
		return Number(this.#model.today.slice(0, 4));
	}

	ledgerOf(userId = this.#model.me) {
		const data = this.#model.resource.data;
		const account = this.#model.accountOf(userId, this.year);
		return yearLedger({
			year: this.year,
			today: this.#model.today,
			now: this.#model.nowIso,
			blocks: (data?.blocks ?? []).filter((b) => b.userId === userId),
			days: (data?.days ?? []).filter((d) => d.userId === userId),
			holidays: this.#model.holidaysOf(userId, this.year),
			targets: this.#model.targetsOf(userId),
			carryoverMinutes: account?.carryoverMinutes ?? 0,
			startsOn: account?.startsOn ?? null,
		});
	}

	vacationOf(userId = this.#model.me) {
		const days = (this.#model.resource.data?.days ?? []).filter((d) => d.userId === userId);
		return vacationAccount(days, this.#model.accountOf(userId, this.year), this.year, this.#model.today);
	}

	get monthTarget() {
		const month = Number(this.#model.today.slice(5, 7));
		const me = this.#model.me;
		return monthTargetMinutes(this.year, month, this.#model.holidaysOf(me, this.year), this.#model.targetsOf(me));
	}

	get canton(): SwissCanton | null {
		return this.#model.accountOf(this.#model.me, this.year)?.canton ?? null;
	}

	/** The first day a person's time counts in a year: the account's start, else their first entry. */
	#startOf(userId: UserId, year: number): CalendarDate | null {
		const start = this.#model.accountOf(userId, year)?.startsOn;
		const data = this.#model.resource.data;
		return workAccountStart(
			year,
			start ?? null,
			[...(data?.blocks ?? []), ...(data?.days ?? [])].filter((entry) => entry.userId === userId),
		);
	}

	/** The next public holidays from today, over the turn of the year (in this year's canton). */
	upcomingHolidays(count = 6): { date: CalendarDate; label: string }[] {
		const today = this.#model.today;
		const canton = this.canton;
		return [this.year, this.year + 1]
			.flatMap((year) => [...publicHolidays(canton, year)])
			.filter(([date]) => date >= today)
			.slice(0, count)
			.map(([date, label]) => ({ date, label }));
	}

	/** Creates the person's account of the year or changes the one there is. */
	async saveAccount(userId: UserId, input: AccountInput, year = this.year) {
		const account = this.#model.accountOf(userId, year);
		const { api } = this.#workspace;
		if (account) await api.workAccounts.update(account.id, account.revision, input);
		else await api.workAccounts.create({ userId, year, ...input });
	}

	defaults(userId: UserId, year = this.year): AccountInput {
		const account = this.#model.accountOf(userId, year);
		return {
			employedFrom: account?.employedFrom ?? null,
			employedUntil: account?.employedUntil ?? null,
			vacationTenths: account?.vacationTenths ?? defaultVacationTenths,
			carryoverVacationTenths: account?.carryoverVacationTenths ?? 0,
			carryoverMinutes: account?.carryoverMinutes ?? 0,
			startsOn: account?.startsOn ?? null,
			canton: account?.canton ?? null,
		};
	}

	shiftExportMonth(delta: number) {
		const index = this.exportMonth.year * 12 + this.exportMonth.month - 1 + delta;
		this.exportMonth = { year: Math.floor(index / 12), month: (index % 12) + 1 };
	}

	get payroll(): { rows: (PayrollRow & { person: Person })[]; missing: Person[] } {
		const data = this.#model.resource.data;
		const people = data?.people ?? [];
		const { year, month } = this.exportMonth;
		const result = monthPayroll({
			year,
			month,
			today: this.#model.today,
			now: this.#model.nowIso,
			userIds: people.map((p) => p.id),
			blocks: data?.blocks ?? [],
			days: data?.days ?? [],
			weeks: data?.weeks ?? [],
			holidaysOf: (userId) => this.#model.holidaysOf(userId, year),
			targetsOf: (userId) => this.#model.targetsOf(userId),
			startOf: (userId) => this.#startOf(userId, year),
		});
		const byId = new Map(people.map((p) => [p.id, p]));
		return {
			rows: result.rows.map((row) => ({ ...row, person: byId.get(row.userId)! })),
			missing: result.missing.map((id) => byId.get(id)!),
		};
	}

	/** The export as CSV for spreadsheet and payroll programs: semicolons, decimal hours, UTF-8 with BOM. */
	csv(): string {
		const t = (key: Parameters<Workspace['t']>[0]) => this.#workspace.t(key);
		const hours = (minutes: number) => (minutes / 60).toFixed(2);
		const days = (value: number) => value.toFixed(1);
		const groups: Record<PayrollColumn, { head: string[]; cells: (row: PayrollRow) => string[] }> = {
			hours: {
				head: [t('ui.ws.time.export_col_hours'), t('ui.ws.time.export_col_balance')],
				cells: (row) => [hours(row.minutes), hours(row.balance)],
			},
			absences: {
				head: [
					t('ui.ws.time.export_col_sick'),
					t('ui.ws.time.export_col_vacation'),
					t('ui.ws.time.export_col_training'),
				],
				cells: (row) => [days(row.sickDays), days(row.vacationDays), days(row.trainingDays)],
			},
			weekend: { head: [t('ui.ws.time.export_col_weekend')], cells: (row) => [hours(row.weekendMinutes)] },
			expenses: { head: [t('ui.ws.time.export_col_expenses')], cells: (row) => [(row.expenses / 100).toFixed(2)] },
		};
		const chosen = payrollColumns.filter((column) => this.columns.includes(column)).map((column) => groups[column]);
		const quote = (value: string) => (/[;"\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
		const lines = [
			[t('ui.ws.time.export_col_person'), ...chosen.flatMap((group) => group.head)],
			...this.payroll.rows.map((row) => [row.person.name, ...chosen.flatMap((group) => group.cells(row))]),
		];
		return '﻿' + lines.map((line) => line.map(quote).join(';')).join('\r\n') + '\r\n';
	}

	download() {
		const { year, month } = this.exportMonth;
		const name = `${this.#workspace.t('ui.ws.time.export_file')}-${year}-${String(month).padStart(2, '0')}.csv`;
		this.#workspace.platform.files.save(new Blob([this.csv()], { type: 'text/csv;charset=utf-8' }), name);
	}
}
