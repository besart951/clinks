import { addMonths, startOfMonth, isoWeekday } from '@clinks/domain/dates';
import { shiftDate } from '@clinks/domain/swiss-holidays';
import type { UserId } from '@clinks/domain/ids';
import { vacationAccount, defaultVacationTenths } from '@clinks/domain/work-time';
import { vacationDates, vacationPart, type VacationPeriod } from '@clinks/domain/vacations';
import type { Workspace } from '../../workspace-context.ts';
import type { TimeTracking } from './time-tracking.svelte.ts';
import type { TimeAccounts } from './time-accounts.svelte.ts';
import { xlsxBlob, type XlsxSheet } from '../export/xlsx.ts';

type VacationsContext = Pick<Workspace, 't'> & {
	readonly i18n: Pick<Workspace['i18n'], 'date'>;
	readonly platform: Pick<Workspace['platform'], 'files'>;
	readonly session: Pick<Workspace['session'], 'displayName'>;
};

export const balances = ['annual', 'grant', 'carry', 'taken', 'planned', 'left'] as const;
export const views = ['overview', 'month', 'year'] as const;

type Label =
	Extract<Parameters<Workspace['t']>[0], `ui.ws.vacation.${string}`> extends `ui.ws.vacation.${infer K}` ? K : never;
export class Vacations {
	month = $state('');
	view = $state<(typeof views)[number]>('overview');
	search = $state('');
	department = $state('');
	selected = $state<UserId>();
	creating = $state(false);
	readonly workspace: VacationsContext;
	readonly model: TimeTracking;
	readonly accounts: TimeAccounts;
	today = $derived.by(() => this.model.today);
	constructor(workspace: VacationsContext, model: TimeTracking, accounts: TimeAccounts) {
		this.workspace = workspace;
		this.model = model;
		this.accounts = accounts;
		this.month = startOfMonth(model.today);
	}
	label = (key: Label) => this.workspace.t(`ui.ws.vacation.${key}`);
	get year() {
		return Number(this.month.slice(0, 4));
	}
	get data() {
		return this.model.resource.data;
	}
	get canApprove() {
		return this.model.canApprove;
	}
	get people() {
		if (this.canApprove) return this.data?.people ?? [];
		const id = this.model.me;
		return id ? [{ id, name: this.workspace.session.displayName }] : [];
	}
	get departments() {
		return [...new Set(this.data?.departments.values())].sort();
	}
	move(delta: number) {
		const next = addMonths(this.month, this.view === 'month' ? delta : 12 * delta);
		if (next >= '2000-01-01' && next <= '2100-12-31') this.month = next;
	}
	open(id: UserId, create = false) {
		this.selected = id;
		this.creating = create;
	}
	close() {
		this.selected = undefined;
		this.creating = false;
	}
	account(id: UserId, year = this.year) {
		return vacationAccount(
			(this.data?.days ?? []).filter((d) => d.userId === id),
			this.model.accountOf(id, year),
			year,
			this.today,
		);
	}
	dates(id: UserId, period: VacationPeriod) {
		return vacationDates(
			period,
			(this.data?.accounts ?? []).filter((a) => a.userId === id),
		);
	}
	period(row: VacationPeriod) {
		const date = (d: string) => this.workspace.i18n.date(d);
		if (row.startsOn === row.endsOn) return date(row.startsOn) + ' · ' + this.label(vacationPart(row, row.startsOn));
		return (
			date(row.startsOn) +
			(row.startsPm ? ' ' + this.label('pm') : '') +
			' – ' +
			date(row.endsOn) +
			(row.endsAm ? ' ' + this.label('am') : '')
		);
	}
	get departmentsAvailable() {
		return this.canApprove && this.departments.length > 0;
	}
	row(person: { id: UserId; name: string }) {
		const { id } = person;
		const account = this.model.accountOf(id, this.year);
		const balance = this.account(id);
		const requests = (this.data?.requests ?? [])
			.filter((r) => r.userId === id && r.endsOn >= this.year + '-01-01' && r.startsOn <= this.year + '-12-31')
			.sort((a, b) => a.startsOn.localeCompare(b.startsOn));
		const recorded = (this.data?.days ?? [])
			.filter((d) => d.userId === id && d.date.startsWith(this.year + '-') && d.kind === 'vacation')
			.sort((a, b) => a.date.localeCompare(b.date));
		const legacy = recorded.filter((d) => !d.vacationRequestId);
		const dates = new Map<string, { pending: boolean; part: 'am' | 'pm' | 'full' | 'half' }>();
		for (const r of requests.filter((r) => r.status === 'pending'))
			for (const day of this.dates(id, r))
				if (day.date.startsWith(this.year + '-'))
					dates.set(day.date, { pending: true, part: vacationPart(r, day.date) });
		for (const day of recorded) {
			const r = requests.find((r) => r.id === day.vacationRequestId);
			dates.set(day.date, { pending: false, part: r ? vacationPart(r, day.date) : day.half ? 'half' : 'full' });
		}
		const pending = requests.filter((r) => r.status === 'pending');
		const next = recorded.find((d) => d.date >= this.today)?.date;
		const hints = [
			...(!account?.employedFrom || !account.canton ? [this.label('incomplete')] : []),
			...(balance.left < 0 ? [this.label('negative')] : []),
			...(pending.length ? [this.label('open') + ' (' + pending.length + ')'] : []),
		];
		return {
			...person,
			department: this.data?.departments.get(id) ?? '',
			account,
			requests,
			pending,
			dates,
			recorded,
			legacy,
			next,
			hints,
			annual: (account?.vacationTenths ?? defaultVacationTenths) / 10,
			grant: balance.entitlement,
			carry: balance.carryover,
			taken: balance.taken,
			planned: balance.planned,
			left: balance.left,
		};
	}
	rows = $derived.by(() =>
		this.people
			.filter(
				(p) =>
					(!this.department || this.data?.departments.get(p.id) === this.department) &&
					p.name.toLowerCase().includes(this.search.trim().toLowerCase()),
			)
			.map((p) => this.row(p)),
	);
	current = $derived(this.rows.find((r) => r.id === this.selected));
	openRequests = $derived(this.rows.flatMap((row) => row.pending.map((request) => ({ row, request }))));
	calendar = $derived.by(() => {
		if (this.view === 'overview') return [];
		const first = this.view === 'month' ? this.month : this.year + '-01-01';
		const stop = addMonths(first, this.view === 'month' ? 1 : 12);
		const dates = [];
		for (let date = first; date < stop; date = shiftDate(date, 1)) {
			const count = this.rows.filter((r) => r.dates.has(date)).length;
			dates.push({ date, count, weekend: isoWeekday(date) > 5 });
		}
		return dates;
	});
	async export() {
		const label = this.label;
		function columns(keys: Label[]) {
			return keys.map((key) => ({ label: label(key), width: key === 'hint' ? 54 : key === 'person' ? 30 : 19 }));
		}
		const sheets: XlsxSheet[] = [
			{
				name: label('overview'),
				columns: columns(['person', 'department', 'entry', 'exit', ...balances, 'hint', 'asof']),
				rows: this.rows.map((r) => [
					r.name,
					r.department,
					r.account?.employedFrom ? { date: r.account.employedFrom } : null,
					r.account?.employedUntil ? { date: r.account.employedUntil } : null,
					...balances.map((k) => r[k]),
					r.hints.join(' · '),
					{ date: this.today },
				]),
			},
			{
				name: label('details'),
				columns: columns(['person', 'day', 'days', 'status']),
				rows: this.rows.flatMap((r) =>
					[...r.dates]
						.sort(([a], [b]) => a.localeCompare(b))
						.map(([date, d]) => [
							r.name,
							{ date },
							d.part === 'full' ? 1 : 0.5,
							label(d.pending ? 'pending' : 'approved'),
						]),
				),
			},
		];
		await this.workspace.platform.files.save(xlsxBlob(sheets), label('plan') + '-' + this.year + '.xlsx');
	}
}
