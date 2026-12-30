import type { RequestContext } from '../repository.ts';
import type { RepositoryFactory } from '../workspace-tables.ts';

export function timeCollections(repository: RepositoryFactory, context: Pick<RequestContext, 'actorId' | 'can'>) {
	// Own rows; approvers also see the team's (the sync streams send nothing else).
	const ownOrTeam = (row: { userId: string }) => row.userId === context.actorId() || context.can('time.approve');
	return {
		timeEntries: repository('time_entries'),
		workBlocks: repository('work_time_blocks', ownOrTeam),
		workDays: repository('work_time_days', ownOrTeam),
		workWeeks: repository('work_time_weeks', ownOrTeam),
		vacationRequests: repository('vacation_requests', ownOrTeam),
		workAccounts: repository('work_time_accounts', ownOrTeam),
		// One's own target time, and everyone's for who reads the contacts, approves time or manages the team.
		targetTimes: repository(
			'employee_target_times',
			(row) =>
				row.userId === context.actorId() ||
				context.can('contacts.read') ||
				context.can('time.approve') ||
				context.can('team.manage'),
		),
	} as const;
}
