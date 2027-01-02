import type { TenantId } from '@clinks/domain/ids';
import { type UserId } from '@clinks/domain/ids';
import type { CalendarDate } from '@clinks/domain/records';
import type { VacationRequest } from '@clinks/domain/vacations';
import {
	type TargetTimeEntry,
	type TimeGap,
	type WorkAccount,
	type WorkBlock,
	type WorkDay,
	type WorkWeek,
} from '@clinks/domain/work-time';
import type { Person } from '../../data/workspace-tables.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';

export type TimeTrackingContext = Pick<Workspace, 'changes'> & {
	readonly api: Pick<
		Workspace['api'],
		| 'employeeFacets'
		| 'people'
		| 'targetTimes'
		| 'vacationRequests'
		| 'workAccounts'
		| 'workBlocks'
		| 'workDays'
		| 'workWeeks'
	>;
	readonly session: Pick<Workspace['session'], 'can' | 'user' | 'tenantId'>;
	readonly sync: Pick<NonNullable<Workspace['sync']>, 'lastSyncedAt'> | null;
	readonly platform?: Pick<Workspace['platform'], 'location'>;
};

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

/** The selected account and day are read at action time, including after a tenant switch. */
export interface TimeState {
	readonly me: UserId | undefined;
	readonly tenantId: TenantId | null;
	readonly today: CalendarDate;
	readonly selected: CalendarDate;
	readonly nowIso: string;
	readonly running: WorkBlock | undefined;
	readonly team: TeamWeek[];
	blocksOf(date: CalendarDate): WorkBlock[];
	dayOf(date: CalendarDate): WorkDay | undefined;
	weekOf(date: CalendarDate): WorkWeek | undefined;
}
export function timeResource(workspace: TimeTrackingContext) {
	const { api, session } = workspace;
	return new Resource<TimeData>(
		workspace.changes,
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
			const targets = Map.groupBy(entries ?? [], (entry) => entry.userId);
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
