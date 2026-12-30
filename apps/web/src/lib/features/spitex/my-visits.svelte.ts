import { startOfWeek, toCalendarDate } from '@clinks/domain/dates';
import { isReleased } from '@clinks/domain/spitex-release';
import type { Appointment } from '@clinks/domain/appointments';
import type { CareContact, MyVisits, VisitParty, WeekRelease } from '@clinks/domain/care';
import type { CalendarDate } from '@clinks/domain/records';
import { partyTableNames } from '../../data/parties/directory.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { CalendarPeriod } from '../calendar/calendar-period.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';

type MyVisitsContext = Pick<Workspace, 'changes'> & {
	readonly api: Pick<Workspace['api'], 'myVisits'>;
};

/**
 * A staff member's own plan, read-only: the released weeks of the calendar's period (a day, a week or a month). All
 * released weeks are loaded at once; a week the planning has not released yet shows nothing.
 */
export class MyVisitsModel {
	readonly resource: Resource<MyVisits>;
	readonly period: CalendarPeriod;

	constructor(workspace: MyVisitsContext, period: CalendarPeriod) {
		this.period = period;
		this.resource = new Resource(
			workspace.changes,
			['appointments', ...partyTableNames, 'partyLinks', 'weekReleases'],
			() => workspace.api.myVisits(),
		);
	}

	/** The Monday of the week on show (the first one, in a month). */
	get week(): CalendarDate {
		return startOfWeek(this.period.anchor);
	}

	#releaseOf(week: CalendarDate): WeekRelease | null {
		return this.resource.data?.releases.find((release) => release.weekStart === week) ?? null;
	}

	#isReleased(date: CalendarDate): boolean {
		return isReleased(this.resource.data?.releases ?? [], startOfWeek(date));
	}

	/** Whether any week of the period is released. */
	get released(): boolean {
		return this.period.shownDays.some((date) => this.#isReleased(date));
	}

	/** The visits of a day, in order; none before its week is released. */
	on(date: CalendarDate): Appointment[] {
		if (!this.#isReleased(date)) return [];
		return (this.resource.data?.visits ?? []).filter((visit) => toCalendarDate(visit.start) === date);
	}

	/** The days of the released weeks that have visits, each with its visits in order. */
	get days(): { date: CalendarDate; visits: Appointment[] }[] {
		return this.period.shownDays
			.map((date) => ({ date, visits: this.on(date) }))
			.filter((day) => day.visits.length > 0);
	}

	client(visit: Appointment): VisitParty | null {
		return this.resource.data?.clients.find((client) => client.id === visit.partyId) ?? null;
	}

	/** Who to call for the visit's client: emergency contact and GP. */
	careContacts(visit: Appointment): CareContact[] {
		return (this.resource.data?.careContacts ?? []).filter((contact) => contact.clientId === visit.partyId);
	}

	/** Planned («new») or changed after the week was released: the plan the person saw is out of date. */
	change(visit: Appointment): 'new' | 'changed' | null {
		const releasedAt = this.#releaseOf(startOfWeek(toCalendarDate(visit.start)))?.createdAt;
		if (!releasedAt || visit.updatedAt <= releasedAt) return null;
		return visit.createdAt > releasedAt ? 'new' : 'changed';
	}
}
