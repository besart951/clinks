import type { VacationRequest } from '@clinks/domain/vacations';
import { addDays, atTime, isoWeek, startOfWeek, today, toCalendarDate } from '@clinks/domain/dates';
import { newId, type UserId } from '@clinks/domain/ids';
import type { CalendarDate } from '@clinks/domain/records';
import {
	dayBalance,
	dayTotals,
	missingWorkDays,
	workAccountStart,
	type TimeGap,
	publicHolidays,
	requiredBreakMinutes,
	weeklyTargetOn,
	workWeekDates,
	type DayBalance,
	type TargetSchedule,
	type TargetTimeEntry,
	type WorkAccount,
	type WorkBlock,
	type WorkBlockKind,
	type WorkDay,
	type WorkDayKind,
	type WorkExtra,
	type WorkWeek,
} from '@clinks/domain/work-time';
import type { Person } from '../../data/workspace-api.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';

export type TimeData = {
	blocks: WorkBlock[];
	days: WorkDay[];
	weeks: WorkWeek[];
	accounts: WorkAccount[];
	requests: VacationRequest[];
	departments: Map<string, string>;
	people: Person[];
	targetsLoaded: boolean;
	/** Target times per person, where the caller may see them. */
	targets: Map<UserId, TargetTimeEntry[]>;
};

/** One person's week as the approver sees it. */
export type TeamWeek = {
	person: Person;
	worked: number;
	balance: number;
	week: WorkWeek | undefined;
	missingBreaks: number;
	absences: number;
};

export type TimeGapRow = TimeGap & { userId: UserId; name: string; status: WorkWeek['status'] | undefined };

export type ClockState = 'work' | 'break' | 'off';

/**
 * Zeiterfassung: the caller's clock, their week and the chosen day; for approvers the team's handed-in weeks.
 * Every write goes through the synced repositories; the API keeps rows personal and closed weeks locked.
 */
export class TimeTracking {
	readonly resource: Resource<TimeData>;
	selected = $state<CalendarDate>(today());
	/** Ticks once a second while the page is open, so running blocks and the clock move. */
	now = $state(Date.now());
	#workspace: Workspace;
	/** Holidays by canton and year; they never change, so they are worked out once. */
	#holidays = new Map<string, Map<CalendarDate, string>>();

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
		const { api, session } = workspace;
		this.resource = new Resource(
			workspace.db,
			[
				'workBlocks',
				'workDays',
				'workWeeks',
				'workAccounts',
				'vacationRequests',
				'employeeFacets',
				'targetTimes',
				'users',
				'memberships',
			],
			async () => {
				const [blocks, days, weeks, accounts, people, entries, requests, facets] = await Promise.all([
					api.workBlocks.list(),
					api.workDays.list(),
					api.workWeeks.list(),
					api.workAccounts.list(),
					session.can('time.approve') ? api.people() : Promise.resolve([]),
					api.targetTimes.list().catch(() => null),
					api.vacationRequests.list(),
					session.can('time.approve') && session.can('contacts.read')
						? api.employeeFacets.list().catch(() => [])
						: Promise.resolve([]),
				]);
				const targets = new Map<UserId, TargetTimeEntry[]>();
				for (const entry of entries ?? []) targets.set(entry.userId, [...(targets.get(entry.userId) ?? []), entry]);
				return {
					blocks,
					days,
					weeks,
					accounts,
					people,
					targets,
					requests,
					departments: new Map(facets.filter((f) => f.userId && f.department).map((f) => [f.userId!, f.department])),
					targetsLoaded: entries !== null,
				};
			},
		);
	}

	get me(): UserId | undefined {
		return this.#workspace.session.user?.id;
	}

	get canApprove() {
		return this.#workspace.session.can('time.approve');
	}

	get #nowIso() {
		return new Date(this.now).toISOString();
	}

	readonly today = $derived(toCalendarDate(new Date(this.now)));

	/** No inferences during initial sync or when the target schedule failed to load. */
	gaps(team: boolean): TimeGapRow[] {
		const data = this.resource.data;
		const { session, sync } = this.#workspace;
		const me = this.me;
		if (
			!data?.targetsLoaded ||
			!me ||
			(sync && !sync.lastSyncedAt) ||
			(team ? !this.canApprove : !session.can('time.track'))
		)
			return [];
		const people = team ? data.people : [{ id: me, name: '' }];
		const week = this.selected;
		const today = this.today;
		return people.flatMap(({ id: userId, name }) => {
			const blocks = data.blocks.filter((b) => b.userId === userId);
			const days = data.days.filter((d) => d.userId === userId);
			const status = this.weekOf(week, userId)?.status;
			return missingWorkDays({
				week,
				today,
				blocks,
				days,
				targets: this.targetsOf(userId),
				startOf: (year) => workAccountStart(year, this.accountOf(userId, year)?.startsOn ?? null, [...days, ...blocks]),
				holiday: (date) => this.holidaysOf(userId, Number(date.slice(0, 4))).has(date),
			}).map((gap) => ({ ...gap, userId, name, status }));
		});
	}

	blocksOf(date: CalendarDate, userId = this.me): WorkBlock[] {
		return (this.resource.data?.blocks ?? [])
			.filter((b) => b.userId === userId && b.date === date)
			.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
	}

	dayOf(date: CalendarDate, userId = this.me): WorkDay | undefined {
		return (this.resource.data?.days ?? []).find((d) => d.userId === userId && d.date === date);
	}

	weekOf(date: CalendarDate, userId = this.me): WorkWeek | undefined {
		const monday = startOfWeek(date);
		return (this.resource.data?.weeks ?? []).find((w) => w.userId === userId && w.weekStart === monday);
	}

	/** A person's target times; the day's own is read with `weeklyTargetOn`. */
	targetsOf(userId: UserId | undefined): TargetSchedule {
		return (userId && this.resource.data?.targets.get(userId)) || [];
	}

	accountOf(userId: UserId | undefined, year: number): WorkAccount | undefined {
		return (this.resource.data?.accounts ?? []).find((a) => a.userId === userId && a.year === year);
	}

	/**
	 * The public holidays of the person's work canton in a year: the canton of that year's account, else of their
	 * latest account; none while no canton is set.
	 */
	holidaysOf(userId: UserId | undefined, year: number): Map<CalendarDate, string> {
		const latest = (this.resource.data?.accounts ?? [])
			.filter((a) => a.userId === userId && a.canton)
			.sort((a, b) => b.year - a.year)[0];
		const canton = this.accountOf(userId, year)?.canton ?? latest?.canton ?? null;
		const key = `${canton}:${year}`;
		let holidays = this.#holidays.get(key);
		if (!holidays) this.#holidays.set(key, (holidays = publicHolidays(canton, year)));
		return holidays;
	}

	balance(date: CalendarDate, userId = this.me): DayBalance {
		const holiday = this.holidaysOf(userId, Number(date.slice(0, 4))).has(date);
		return dayBalance(
			date,
			this.dayOf(date, userId),
			this.blocksOf(date, userId),
			weeklyTargetOn(this.targetsOf(userId), date),
			this.#nowIso,
			holiday,
		);
	}

	get nowIso() {
		return this.#nowIso;
	}

	get week(): CalendarDate[] {
		return workWeekDates(this.selected);
	}

	get weekNumber() {
		return isoWeek(this.selected);
	}

	/** Balance of the selected week so far: past days, and today once something is recorded for it. */
	weekBalance(userId = this.me, dates = this.week): number {
		return dates.reduce((sum, date) => {
			if (date > this.today) return sum;
			const day = this.balance(date, userId);
			return date < this.today || day.worked + day.credited > 0 ? sum + day.balance : sum;
		}, 0);
	}

	get running(): WorkBlock | undefined {
		return (this.resource.data?.blocks ?? []).find((b) => b.userId === this.me && b.endsAt === null);
	}

	get clock(): ClockState {
		return this.running?.kind ?? 'off';
	}

	/** Worked today, in seconds, for the live clock. */
	get todaySeconds(): number {
		const now = this.now;
		return (
			this.blocksOf(this.today)
				.filter((b) => b.kind === 'work')
				.reduce((sum, b) => sum + Math.max(0, (b.endsAt ? Date.parse(b.endsAt) : now) - Date.parse(b.startsAt)), 0) /
			1000
		);
	}

	get todayTotals() {
		return dayTotals(this.blocksOf(this.today), this.#nowIso);
	}

	// Clock -------------------------------------------------------------------------------------------------------

	async #start(kind: WorkBlockKind, note = '') {
		const me = this.me;
		if (!me) return;
		const at = this.#nowIso;
		await this.#workspace.api.workBlocks.create({
			userId: me,
			date: this.today,
			startsAt: at,
			endsAt: null,
			kind,
			note,
		});
	}

	async #stopRunning() {
		const running = this.running;
		if (running) await this.#workspace.api.workBlocks.update(running.id, running.revision, { endsAt: this.#nowIso });
		return running;
	}

	async clockIn() {
		if (this.running) return;
		await this.#start('work', this.blocksOf(this.today).findLast((b) => b.kind === 'work')?.note ?? '');
	}

	async startBreak() {
		await this.#stopRunning();
		await this.#start('break');
	}

	async resume() {
		const last = this.blocksOf(this.today).findLast((b) => b.kind === 'work');
		await this.#stopRunning();
		await this.#start('work', last?.note ?? '');
	}

	async clockOut() {
		await this.#stopRunning();
	}

	// Blocks of the selected day ------------------------------------------------------------------------------------

	async addBlock(input: { from: string; to: string; kind: WorkBlockKind; note: string }) {
		const me = this.me;
		if (!me) return;
		await this.#workspace.api.workBlocks.create({
			userId: me,
			date: this.selected,
			startsAt: atTime(this.selected, input.from),
			endsAt: atTime(input.to < input.from ? addDays(this.selected, 1) : this.selected, input.to),
			kind: input.kind,
			note: input.note.trim(),
		});
	}

	async updateBlock(block: WorkBlock, input: { from: string; to: string | null; kind: WorkBlockKind; note: string }) {
		const to = input.to;
		await this.#workspace.api.workBlocks.update(block.id, block.revision, {
			startsAt: atTime(block.date, input.from),
			endsAt: to === null ? null : atTime(to < input.from ? addDays(block.date, 1) : block.date, to),
			kind: input.kind,
			note: input.note.trim(),
		});
	}

	removeBlock(block: WorkBlock) {
		return this.#workspace.api.workBlocks.remove(block.id);
	}

	/** Lengthens the day's first break so it meets the legal minimum. */
	async completeBreak(date: CalendarDate) {
		const blocks = this.blocksOf(date);
		const { work, breaks } = dayTotals(blocks, this.#nowIso);
		const missing = requiredBreakMinutes(work) - breaks;
		const pause = blocks.find((b) => b.kind === 'break' && b.endsAt);
		if (missing <= 0 || !pause?.endsAt) return;
		const end = new Date(Date.parse(pause.endsAt) + missing * 60_000).toISOString();
		await this.#workspace.api.workBlocks.update(pause.id, pause.revision, { endsAt: end });
		const next = blocks.find((b) => b.startsAt === pause.endsAt && b.kind === 'work');
		if (next) await this.#workspace.api.workBlocks.update(next.id, next.revision, { startsAt: end });
	}

	// The day ---------------------------------------------------------------------------------------------------------

	async #saveDay(patch: Partial<Pick<WorkDay, 'kind' | 'half' | 'note' | 'extras'>>) {
		const me = this.me;
		if (!me) return;
		const day = this.dayOf(this.selected);
		if (day) await this.#workspace.api.workDays.update(day.id, day.revision, patch);
		else
			await this.#workspace.api.workDays.create({
				userId: me,
				date: this.selected,
				kind: 'work',
				half: false,
				note: '',
				extras: [],
				...patch,
			});
	}

	setKind(kind: WorkDayKind) {
		return this.#saveDay({
			kind,
			half: kind === 'work' || kind === 'off' ? false : (this.dayOf(this.selected)?.half ?? false),
		});
	}

	setHalf(half: boolean) {
		return this.#saveDay({ half });
	}

	setNote(note: string) {
		return this.#saveDay({ note: note.trim() });
	}

	addExtra(extra: Omit<WorkExtra, 'id'>) {
		const extras = this.dayOf(this.selected)?.extras ?? [];
		return this.#saveDay({ extras: [...extras, { ...extra, id: newId() }] });
	}

	removeExtra(id: string) {
		return this.#saveDay({ extras: (this.dayOf(this.selected)?.extras ?? []).filter((e) => e.id !== id) });
	}

	// The week ---------------------------------------------------------------------------------------------------------

	async submitWeek() {
		const me = this.me;
		if (!me || this.weekOf(this.selected)) return;
		await this.#stopRunningIfInWeek();
		await this.#workspace.api.workWeeks.create({
			userId: me,
			weekStart: startOfWeek(this.selected),
			status: 'submitted',
			decidedBy: null,
			decidedAt: null,
		});
	}

	async #stopRunningIfInWeek() {
		const running = this.running;
		if (running && startOfWeek(running.date) === startOfWeek(this.selected)) await this.clockOut();
	}

	async withdrawWeek() {
		const week = this.weekOf(this.selected);
		if (week?.status === 'submitted') await this.#workspace.api.workWeeks.remove(week.id);
	}

	// Team ---------------------------------------------------------------------------------------------------------

	get team(): TeamWeek[] {
		const dates = this.week;
		return (this.resource.data?.people ?? []).map((person) => {
			const balances = dates.map((d) => this.balance(d, person.id));
			return {
				person,
				worked: balances.reduce((sum, b) => sum + b.worked, 0),
				balance: this.weekBalance(person.id, dates),
				week: this.weekOf(this.selected, person.id),
				missingBreaks: balances.filter((b) => b.missingBreak > 0).length,
				absences: dates.filter((d) => {
					const kind = this.dayOf(d, person.id)?.kind;
					return kind !== undefined && kind !== 'work' && kind !== 'off';
				}).length,
			};
		});
	}

	approve(week: WorkWeek) {
		return this.#workspace.api.workWeeks.update(week.id, week.revision, {
			status: 'approved',
			// The API records who decided; the demo keeps what is sent.
			decidedBy: this.me ?? null,
			decidedAt: new Date(this.now).toISOString(),
		});
	}

	async approveAll() {
		for (const row of this.team) if (row.week?.status === 'submitted') await this.approve(row.week);
	}

	handBack(week: WorkWeek) {
		return this.#workspace.api.workWeeks.remove(week.id);
	}
}

/** Minutes as «8:24», with a sign when asked («+0:33», «−1:05»). */
export function formatMinutes(minutes: number, signed = false): string {
	const sign = minutes < 0 ? '−' : signed && minutes > 0 ? '+' : '';
	const abs = Math.abs(Math.round(minutes));
	return `${sign}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, '0')}`;
}

/** Seconds as «05:12:09» for the live clock. */
export function formatClock(seconds: number): string {
	const s = Math.floor(seconds);
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}
