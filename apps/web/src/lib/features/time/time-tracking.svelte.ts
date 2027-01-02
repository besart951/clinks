import { isoWeek, startOfWeek, toCalendarDate, today } from '@clinks/domain/dates';
import { type UserId } from '@clinks/domain/ids';
import type { CalendarDate } from '@clinks/domain/records';
import {
	dayBalance,
	missingWorkDays,
	publicHolidays,
	weeklyTargetOn,
	workAccountStart,
	workWeekDates,
	type DayBalance,
	type TargetSchedule,
	type WorkAccount,
	type WorkBlock,
	type WorkDay,
	type WorkWeek,
} from '@clinks/domain/work-time';
import { Resource } from '../../state/resource.svelte.ts';
import { BlockActions } from './block-actions.ts';
import { ClockActions } from './clock-actions.ts';
import { DayActions } from './day-actions.ts';
import {
	timeResource,
	type ClockState,
	type TeamWeek,
	type TimeData,
	type TimeGapRow,
	type TimeState,
	type TimeTrackingContext,
} from './time-data.ts';
import { WeekActions } from './week-actions.ts';

/**
 * Zeiterfassung: the caller's clock, their week and the chosen day; for approvers the team's handed-in weeks.
 * Every write goes through the synced repositories; the API keeps rows personal and closed weeks locked.
 */
export class TimeTracking implements TimeState {
	readonly resource: Resource<TimeData>;
	selected = $state<CalendarDate>(today());
	/** Ticks once a second while the page is open, so running blocks and the clock move. */
	now = $state(Date.now());
	#workspace: TimeTrackingContext;
	/** Holidays by canton and year; they never change, so they are worked out once. */
	#holidays = new Map<string, Map<CalendarDate, string>>();

	readonly timer: ClockActions;
	readonly blocks: BlockActions;
	readonly days: DayActions;
	readonly weeks: WeekActions;
	constructor(workspace: TimeTrackingContext) {
		this.#workspace = workspace;
		this.resource = timeResource(workspace);
		const { api, platform } = workspace;
		this.timer = new ClockActions(
			this,
			api.workBlocks,
			platform?.location ? () => platform.location.current() : undefined,
		);
		this.blocks = new BlockActions(this, api.workBlocks);
		this.days = new DayActions(this, api.workDays);
		this.weeks = new WeekActions(this, api.workWeeks, this.timer);
	}
	get tenantId() {
		return this.#workspace.session.tenantId;
	}
	get me(): UserId | undefined {
		return this.#workspace.session.user?.id;
	}

	get canApprove() {
		return this.#workspace.session.can('time.approve');
	}

	get nowIso() {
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
			this.nowIso,
			holiday,
		);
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
}
