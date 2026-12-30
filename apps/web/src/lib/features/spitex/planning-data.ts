import type { Appointment } from '@clinks/domain/appointments';
import type { VisitNeed, WeekRelease } from '@clinks/domain/care';
import { isOffered } from '@clinks/domain/client-status';
import { addDays, startOfWeek, toCalendarDate } from '@clinks/domain/dates';
import type { PartyId } from '@clinks/domain/ids';
import type { CalendarDate } from '@clinks/domain/records';
import { type TourDay } from '@clinks/domain/tour-slots';
import type { PartyReader } from '../../data/parties/directory.ts';
import { loadPartyViews, type PartyView } from '../../data/parties/directory.ts';
import { sessionScope, type ScopedSource } from '../../data/session-scope.ts';
import type { TourRepository } from '../../data/spitex/capacity.ts';
import type { ListQueries } from '../../data/workspace-api.ts';
import { clientStatusOf, rolesOf } from '../contacts/contact-roles.ts';
import { canPlan } from './plan-access.ts';

export type PlanningReader = PartyReader &
	ScopedSource & {
		readonly api: ListQueries<'appointments' | 'weekReleases' | 'visitNeeds'>;
		readonly capacity: Pick<TourRepository, 'ensureWeek' | 'slots'>;
	};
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

/** Collapse reloads caused by the same new visits. Failed requests remain retryable offline. */
function weeklyPlans(capacity: Pick<TourRepository, 'ensureWeek'>) {
	let last: { key: string; wait: Promise<void> } | undefined;
	return (needs: VisitNeed[], from: CalendarDate, to: CalendarDate) => {
		const plans = needs.filter(
			(n) => n.weeklyPlan && n.startsOn <= to && (!n.weeklyPlan.until || n.weeklyPlan.until >= from),
		);
		if (!plans.length) {
			last = undefined;
			return;
		}
		const key =
			from +
			':' +
			plans
				.map((n) => n.id + '.' + n.revision)
				.sort()
				.join(',');
		if (last?.key === key) return last.wait;
		const wait = capacity.ensureWeek(from).then(
			() => {},
			() => {
				if (last?.wait === wait) last = undefined;
			},
		);
		last = { key, wait };
		return wait;
	};
}

export function planningData(workspace: PlanningReader, display: (visit: Appointment) => Appointment) {
	const ensure = weeklyPlans(workspace.capacity);
	const scope = sessionScope(workspace);
	return async (date: CalendarDate): Promise<PlanningData> => {
		scope.check();
		const from = startOfWeek(date),
			to = addDays(from, 6);
		const needs = await workspace.api.visitNeeds.list((row) => !row.retired);
		scope.check();
		if (canPlan(workspace.session)) await ensure(needs, from, to);
		scope.check();
		const [visits, parties, releases, slots] = await Promise.all([
			workspace.api.appointments.list(
				(row) => row.kind === 'spitex' && toCalendarDate(row.start) >= from && toCalendarDate(row.start) <= to,
			),
			loadPartyViews(workspace),
			workspace.api.weekReleases.list((row) => row.weekStart === from),

			canPlan(workspace.session) ? workspace.capacity.slots(date).catch(() => null) : null,
		]);
		scope.check();
		return {
			weekStart: from,
			needs,
			slots,
			visits: visits.map(display),
			parties: new Map(parties.map((party) => [party.id, party])),
			clients: parties.filter(
				(party) => !party.party.archived && rolesOf(party).includes('client') && isOffered(clientStatusOf(party)),
			),
			release: releases[0] ?? null,
		};
	};
}
