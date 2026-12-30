import type { Appointment } from '@clinks/domain/appointments';
import type { WeekRelease } from '@clinks/domain/care';
import { atTime, minutesBetween, minutesToTime, startOfWeek, toCalendarDate } from '@clinks/domain/dates';
import type { UserId } from '@clinks/domain/ids';
import { partyVisitLabel } from '@clinks/domain/party';
import type { CalendarDate } from '@clinks/domain/records';
import { withinArrivalWindow } from '@clinks/domain/scheduling';
import { selectable } from '@clinks/domain/tour-slots';
import { partyTableNames, type PartyView } from '../../data/parties/directory.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { AppointmentEdits, type AppointmentTimes } from '../calendar/appointment-edits.ts';
import { appointmentWriter } from '../calendar/appointment-writes.ts';
import { CalendarPeriod } from '../calendar/calendar-period.svelte.ts';
import type { Person } from '../collaboration/people.svelte.ts';
import { visitsOn } from './load.ts';
import { AutomaticAssignments, type AssignmentSource } from './automatic-assignments.svelte.ts';
import { planningData, type PlanningData, type PlanningReader } from './planning-data.ts';
import { weekReleaseActions } from './week-release.ts';

type PlanningContext = PlanningReader &
	AssignmentSource &
	Pick<Workspace, 'changes' | 'run'> & {
		readonly api: {
			appointments: Pick<Workspace['api']['appointments'], 'get' | 'update'>;
			weekReleases: Pick<Workspace['api']['weekReleases'], 'create' | 'remove'>;
		};
		readonly platform: Pick<Workspace['platform'], 'preferences'>;
		readonly session: Pick<Workspace['session'], 'tenant'>;
	};

/** The daily dispatch board for home-care visits. */
export class PlanningModel {
	readonly resource: Resource<PlanningData>;
	/** One day on show; the whole week is loaded (the week strip, the release). */
	readonly period: CalendarPeriod;
	/** Staff columns hidden from the plan; their visits stay assigned. */
	hiddenPeople = $state<UserId[]>([]);
	readonly #edits: AppointmentEdits;
	readonly #workspace: PlanningContext;
	readonly #assignments: AutomaticAssignments;
	readonly changeRelease: ReturnType<typeof weekReleaseActions>;

	/** `ondate` hears each day the plan moves to, so a page around it can keep the same day. */
	constructor(workspace: PlanningContext, anchor?: CalendarDate, ondate?: (date: CalendarDate) => void) {
		this.#workspace = workspace;
		this.#edits = new AppointmentEdits({
			save: appointmentWriter(workspace, (row) => this.label(row)),
			patch: (update) => this.resource.patch((data) => ({ ...data, visits: data.visits.map(update) })),
			reload: () => void this.resource.reload(true),
		});
		this.period = new CalendarPeriod({
			units: ['day'],
			jumps: ['day', 'week'],
			anchor,
			weekdays: { key: 'spitex', preferences: workspace.platform.preferences },
			onchange: () => {
				ondate?.(this.date);
				void this.resource.reload(true);
			},
		});

		const load = planningData(workspace, this.#edits.display);
		this.resource = new Resource(
			workspace.changes,
			['appointments', ...partyTableNames, 'weekReleases', 'visitNeeds', 'workDays', 'workWindows'],
			() => load(this.date),
		);
		this.#assignments = new AutomaticAssignments(workspace, () => this.resource.reload(true));
		this.changeRelease = weekReleaseActions(workspace, () => this.currentWeek);
	}

	get currentWeek() {
		return this.resource.data?.weekStart === this.weekStart ? this.resource.data : null;
	}
	get assigning() {
		return this.#assignments.busy;
	}
	get date(): CalendarDate {
		return this.period.anchor;
	}

	get day(): Appointment[] {
		return visitsOn(this.currentWeek?.visits ?? [], this.date);
	}

	get open(): Appointment[] {
		return this.day
			.filter((row) => row.assigneeId === null)
			.sort((left, right) =>
				left.durationOnly && right.durationOnly
					? (left.seriesId ?? left.id).localeCompare(right.seriesId ?? right.id)
					: Number(!!left.durationOnly) - Number(!!right.durationOnly) || left.start.localeCompare(right.start),
			);
	}

	get assignableOpen() {
		return this.open.filter(selectable);
	}
	get slots() {
		const day = this.currentWeek?.slots;
		return day?.date === this.date ? day : null;
	}

	get groups() {
		const assigned = this.day.filter((v) => v.assigneeId).sort((a, b) => a.start.localeCompare(b.start));
		return Array.from(Map.groupBy([...this.open, ...assigned], (v) => v.partyId ?? v.id));
	}
	get weekStart(): CalendarDate {
		return startOfWeek(this.date);
	}

	get release(): WeekRelease | null {
		return this.currentWeek?.release ?? null;
	}

	/** What a release shows to whom: planned visits, the people they go to, and visits nobody has yet. */
	get weekSummary(): { visits: number; people: number; open: number } {
		const planned = (this.currentWeek?.visits ?? []).filter((row) => row.status !== 'cancelled');
		const assigned = planned.filter((row) => row.assigneeId !== null);
		return {
			visits: assigned.length,
			people: new Set(assigned.map((row) => row.assigneeId)).size,
			open: planned.length - assigned.length,
		};
	}

	/** Planned or changed after the week was released: the person has seen an earlier plan. */
	changedSinceRelease(visit: Appointment): boolean {
		return this.release !== null && visit.updatedAt > this.release.createdAt;
	}

	togglePerson(id: UserId) {
		this.hiddenPeople = this.hiddenPeople.includes(id)
			? this.hiddenPeople.filter((candidate) => candidate !== id)
			: [...this.hiddenPeople, id];
	}

	/** The week strip: the week of the day on show, without the weekdays hidden here. */
	get week(): CalendarDate[] {
		return this.period.withoutHidden(this.period.week);
	}

	minutesFor(userId: UserId, date: CalendarDate): number {
		return (this.currentWeek?.visits ?? [])
			.filter((row) => row.assigneeId === userId && toCalendarDate(row.start) === date && row.status !== 'cancelled')
			.reduce((sum, row) => sum + minutesBetween(row.start, row.end), 0);
	}

	openOn(date: CalendarDate): number {
		return (this.currentWeek?.visits ?? []).filter(
			(row) => row.assigneeId === null && toCalendarDate(row.start) === date && row.status !== 'cancelled',
		).length;
	}

	setDate(date: CalendarDate) {
		this.period.setAnchor(date);
	}

	moveTimes(visit: Appointment, assigneeId: UserId | null, minutes: number | null) {
		// Return a released visit to its requested interval, even after moving it on the staff track.
		const requested =
			!assigneeId && visit.preferredTimes && toCalendarDate(visit.preferredTimes.start) === this.date
				? visit.preferredTimes
				: null;
		const start = requested?.start ?? (minutes === null ? visit.start : atTime(this.date, minutesToTime(minutes)));
		const end =
			requested?.end ??
			new Date(
				new Date(start).getTime() + (new Date(visit.end).getTime() - new Date(visit.start).getTime()),
			).toISOString();
		const outside =
			assigneeId !== null &&
			!withinArrivalWindow(
				start,
				visit.arrivalWindow,
				this.slots?.timeZone ?? this.#workspace.session.tenant?.timeZone,
			);
		return { start, end, outside };
	}

	assign(visit: Appointment, assigneeId: UserId | null, minutes: number | null) {
		const { start, end, outside } = this.moveTimes(visit, assigneeId, minutes);
		return this.#edits.submit(visit, { kind: 'assign', patch: { assigneeId, start, end }, outside });
	}

	/** «Anna Meier · Morgenpflege»: how toasts name a visit. */
	label(visit: Appointment): string {
		return partyVisitLabel(visit, visit.partyId ? this.currentWeek?.parties.get(visit.partyId)?.name : null);
	}

	retime(visit: Appointment, times: AppointmentTimes) {
		return this.#edits.resize(visit, times);
	}

	autoAssign(staff: readonly Pick<Person, 'id'>[]) {
		return this.#assignments.submit(
			this.open,
			this.day,
			staff.map((person) => person.id),
			this.slots,
		);
	}
	/** The client a visit is for, from the plan's parties. */
	clientOf(visit: Appointment): PartyView | null {
		return visit.partyId ? (this.currentWeek?.parties.get(visit.partyId) ?? null) : null;
	}

	/** Someone's planned minutes across the week on show. */
	weekMinutesFor(userId: UserId) {
		return this.week.reduce((sum, day) => sum + this.minutesFor(userId, day), 0);
	}
}
