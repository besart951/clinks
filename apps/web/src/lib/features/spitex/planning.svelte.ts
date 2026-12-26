import { partyVisitLabel } from '@clinks/domain/party';
import { isOffered } from '@clinks/domain/client-status';
import { saveTimes, TimeEdits, type AppointmentTimes } from '../calendar/retime.ts';
import { clientStatusOf, rolesOf } from '../contacts/contact-roles.ts';
import { toast } from 'svelte-sonner';
import {
	addDays,
	atTime,
	minutesToTime,
	timeToMinutes,
	toCalendarDate,
	startOfWeek,
	minutesBetween,
} from '@clinks/domain/dates';
import type { PartyId, UserId } from '@clinks/domain/ids';
import { selectable, findPlacement, type TourDay } from '@clinks/domain/tour-slots';
import type { VisitNeed } from '@clinks/domain/care';
import { planAssignments, withinArrivalWindow } from '@clinks/domain/scheduling';
import type { Appointment } from '@clinks/domain/appointments';
import type { WeekRelease } from '@clinks/domain/care';
import type { CalendarDate } from '@clinks/domain/records';
import { loadPartyViews, partyTableNames, type PartyView } from '../../data/parties.ts';
import { Resource } from '../../state/resource.svelte.ts';
import { visitsOn } from './load.ts';
import { CalendarPeriod } from '../calendar/calendar-period.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';
import type { Person } from '../collaboration/people.svelte.ts';

export interface PlanningData {
	needs: VisitNeed[];
	slots: TourDay | null;
	weekStart: CalendarDate;
	visits: Appointment[];
	parties: Map<PartyId, PartyView>;
	/** The clients to choose from: everyone but the ended ones (`isOffered`); the API refuses paused ones. */
	clients: PartyView[];
	/** The release of the week on show, if it is released to the staff. */
	release: WeekRelease | null;
}

/** The daily dispatch board for home-care visits. */
export class PlanningModel {
	readonly resource: Resource<PlanningData>;
	/** One day on show; the whole week is loaded (the week strip, the release). */
	readonly period: CalendarPeriod;
	/** Staff columns hidden from the plan; their visits stay assigned. */
	hiddenPeople = $state<UserId[]>([]);
	#workspace: Workspace;

	/** `ondate` hears each day the plan moves to, so a page around it can keep the same day. */
	constructor(workspace: Workspace, anchor?: CalendarDate, ondate?: (date: CalendarDate) => void) {
		this.#workspace = workspace;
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
		let ensured: string | undefined;
		this.resource = new Resource(
			workspace.db,
			['appointments', ...partyTableNames, 'weekReleases', 'visitNeeds', 'workDays', 'workWindows'],
			async () => {
				const from = startOfWeek(this.date);
				const to = addDays(from, 6);
				const needs = await workspace.api.visitNeeds.list((row) => !row.retired);
				if (
					workspace.session.can('calendar.write') &&
					workspace.session.can('spitex.write') &&
					needs.some((n) => n.weeklyPlan && n.startsOn <= to && (!n.weeklyPlan.until || n.weeklyPlan.until >= from))
				) {
					const key =
						from +
						':' +
						needs
							.filter((n) => n.weeklyPlan)
							.map((n) => n.id + '.' + n.revision)
							.join(',');
					if (ensured !== key) {
						ensured = key;
						// The local cache remains usable offline. Retry on the next refresh.
						await workspace.capacity.ensureWeek(from).catch(() => {
							ensured = undefined;
						});
					}
				}
				const [visits, parties, releases, slots] = await Promise.all([
					workspace.api.appointments.list(
						(row) => row.kind === 'spitex' && toCalendarDate(row.start) >= from && toCalendarDate(row.start) <= to,
					),
					loadPartyViews(workspace),
					workspace.api.weekReleases.list((row) => row.weekStart === from),

					workspace.session.can('calendar.write') && workspace.session.can('spitex.write')
						? workspace.capacity.slots(this.date).catch(() => null)
						: null,
				]);
				return {
					weekStart: from,
					needs,
					slots,
					visits: visits.map(this.#times.display),
					parties: new Map(parties.map((party) => [party.id, party])),
					clients: parties.filter(
						(party) => !party.party.archived && rolesOf(party).includes('client') && isOffered(clientStatusOf(party)),
					),
					release: releases[0] ?? null,
				};
			},
		);
	}

	get date(): CalendarDate {
		return this.period.anchor;
	}

	get day(): Appointment[] {
		return visitsOn(this.resource.data?.visits ?? [], this.date);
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
		const day = this.resource.data?.slots;
		return day?.date === this.date ? day : null;
	}
	get groups() {
		const groups = new Map<string, Appointment[]>();
		for (const visit of [
			...this.open,
			...this.day.filter((v) => v.assigneeId).sort((a, b) => a.start.localeCompare(b.start)),
		]) {
			const key = visit.partyId ?? visit.id;
			const group = groups.get(key);
			if (group) group.push(visit);
			else groups.set(key, [visit]);
		}
		return Array.from(groups);
	}

	get weekStart(): CalendarDate {
		return startOfWeek(this.date);
	}

	get release(): WeekRelease | null {
		return this.resource.data?.release ?? null;
	}

	/** What a release shows to whom: planned visits, the people they go to, and visits nobody has yet. */
	get weekSummary(): { visits: number; people: number; open: number } {
		const planned = (this.resource.data?.visits ?? []).filter((row) => row.status !== 'cancelled');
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

	/** Shows the week to the staff: everyone sees their own visits. */
	async releaseWeek(week: number) {
		const releasedBy = this.#workspace.session.user?.id;
		if (!releasedBy || this.release) return;
		await this.#workspace.run(
			() => this.#workspace.api.weekReleases.create({ weekStart: this.weekStart, releasedBy }),
			{ success: 'ui.ws.spitex.release.released', successParams: { week } },
		);
	}

	/** Takes the week back: it is a draft again and leaves the staff's devices. */
	async withdrawRelease(week: number) {
		const release = this.release;
		if (!release) return;
		await this.#workspace.run(() => this.#workspace.api.weekReleases.remove(release.id), {
			success: 'ui.ws.spitex.release.withdrawn',
			successParams: { week },
		});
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
		return (this.resource.data?.visits ?? [])
			.filter((row) => row.assigneeId === userId && toCalendarDate(row.start) === date && row.status !== 'cancelled')
			.reduce((sum, row) => sum + minutesBetween(row.start, row.end), 0);
	}

	openOn(date: CalendarDate): number {
		return (this.resource.data?.visits ?? []).filter(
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
		const outside = assigneeId !== null && !withinArrivalWindow(start, visit.arrivalWindow);
		return { start, end, outside };
	}

	async assign(visit: Appointment, assigneeId: UserId | null, minutes: number | null) {
		const { start, end, outside } = this.moveTimes(visit, assigneeId, minutes);
		if (visit.assigneeId === assigneeId && visit.start === start && visit.end === end) return;
		// Roll back our optimistic move even when a network error prevents a refresh.
		// A newer revision received during the request always wins.
		const patch = (values: Pick<Appointment, 'assigneeId' | 'start' | 'end'>) =>
			this.resource.patch((data) => ({
				...data,
				visits: data.visits.map((row) =>
					row.id === visit.id && row.revision === visit.revision ? { ...row, ...values } : row,
				),
			}));
		patch({ assigneeId, start, end });
		const saved = await this.#workspace.run(
			() => this.#workspace.api.appointments.update(visit.id, visit.revision, { assigneeId, start, end }),
			{
				success:
					assigneeId === null
						? 'ui.ws.spitex.unassigned'
						: outside
							? 'ui.ws.spitex.assigned_outside'
							: 'ui.ws.spitex.assigned',
				successParams: { title: this.label(visit) },
			},
		);
		if (saved) patch(saved);
		else {
			patch({ assigneeId: visit.assigneeId, start: visit.start, end: visit.end });
			void this.resource.reload(true);
		}
	}

	/** «Anna Meier · Morgenpflege»: how toasts name a visit. */
	label(visit: Appointment): string {
		return partyVisitLabel(visit, visit.partyId ? this.resource.data?.parties.get(visit.partyId)?.name : null);
	}

	readonly #times = new TimeEdits({
		save: (row, times) => saveTimes(this.#workspace, row, times, this.label(row)),
		patch: (update) => this.resource.patch((data) => ({ ...data, visits: data.visits.map(update) })),
		reload: () => void this.resource.reload(true),
	});

	retime(visit: Appointment, times: AppointmentTimes) {
		return this.#times.resize(visit, times);
	}

	async autoAssign(staff: readonly Person[]) {
		const slots = this.slots;
		if (!slots) {
			toast.error(this.#workspace.t('ui.ws.tour.unavailable'));
			return;
		}
		const date = this.date;
		const clock = new Intl.DateTimeFormat('en-GB', {
			timeZone: slots.timeZone,
			hour: '2-digit',
			minute: '2-digit',
			hourCycle: 'h23',
		});
		const plan = planAssignments(
			this.assignableOpen,
			this.day,
			staff.map((person) => person.id),
			date,
			slots.people,
		).flatMap(({ visit, start, assigneeId }) => {
			const target = timeToMinutes(clock.format(new Date(start)));
			const expected = findPlacement([visit], target, assigneeId, slots);
			return expected?.start === start ? [{ date, target, expected }] : [];
		});
		if (plan.length === 0) {
			toast.info(this.#workspace.t('ui.ws.spitex.nothing_to_assign'));
			return;
		}
		await this.#workspace.run(
			async () => {
				for (const command of plan) await this.#workspace.capacity.place(command);
			},
			{
				success: 'ui.ws.spitex.auto_assigned',
				successParams: { count: plan.length, open: this.open.length - plan.length },
			},
		);
		await this.resource.reload(true);
	}

	/** The client a visit is for, from the plan's parties. */
	clientOf(visit: Appointment): PartyView | null {
		return visit.partyId ? (this.resource.data?.parties.get(visit.partyId) ?? null) : null;
	}

	/** Someone's planned minutes across the week on show. */
	weekMinutesFor(userId: UserId) {
		return this.week.reduce((sum, day) => sum + this.minutesFor(userId, day), 0);
	}
}
