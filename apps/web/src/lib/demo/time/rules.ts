import { startOfWeek } from '@clinks/domain/dates';
import { changesVacation, weekDecision } from '@clinks/domain/work-time';
import { ApiError } from '../../data/api-error.ts';
import { type TableReader } from '../../data/database.ts';
import { type RequestContext } from '../../data/repository.ts';
import { mockError } from '../repository.ts';
import { vacationRules } from './vacation-requests.ts';
import type { DemoRuleMap } from '../rules.ts';
export function workRules(db: TableReader, context: RequestContext) {
	// Working time, as the API's sync guard: own rows only, none in a handed-in week.
	const weekClosed = (row: { tenantId: string; userId: string; date: string }) =>
		db
			.table('workWeeks')
			.some(
				(week) =>
					week.tenantId === row.tenantId && week.userId === row.userId && week.weekStart === startOfWeek(row.date),
			);
	const lockedError = () => {
		const code = 'error.ws.time.week_locked';
		return new ApiError('conflict', context.localize(code), {}, code);
	};
	const workTime = {
		entry: {
			allows: (row: { userId: string }) => row.userId === context.actorId(),
			check: (
				before: { tenantId: string; userId: string; date: string } | null,
				after: { tenantId: string; userId: string; date: string },
			) => {
				if ((before && weekClosed(before)) || weekClosed(after)) throw lockedError();
			},
			keeps: (row: { tenantId: string; userId: string; date: string }) => (weekClosed(row) ? lockedError() : null),
		},
	};

	return {
		work_time_blocks: workTime.entry,
		vacation_requests: vacationRules(db, context),
		work_time_days: {
			...workTime.entry,
			check(before, after) {
				workTime.entry.check(before, after);
				if (changesVacation(before, after)) throw mockError(context, 'forbidden', 'error.forbidden');
				if (
					before?.date !== after.date &&
					db
						.table('workDays')
						.some(
							(d) =>
								d.tenantId === after.tenantId &&
								d.userId === after.userId &&
								d.id !== after.id &&
								d.date === after.date,
						)
				)
					throw mockError(context, 'conflict', 'error.ws.vacation.occupied');
			},
			keeps: (row) =>
				changesVacation(row, null) ? mockError(context, 'forbidden', 'error.forbidden') : workTime.entry.keeps(row),
		},

		work_time_weeks: {
			label: (row) => row.weekStart,
			allows: (row) => row.userId === context.actorId() || context.can('time.approve'),
			check: (before, after) => {
				if (weekDecision(before, after, context.actorId(), context.can('time.approve')) === 'deny')
					throw new ApiError('forbidden', context.localize('error.forbidden'));
			},
			keeps: (row) =>
				weekDecision(row, null, context.actorId(), context.can('time.approve')) !== 'deny'
					? null
					: new ApiError('forbidden', context.localize('error.forbidden')),
		},
		work_time_accounts: { label: (row) => String(row.year) },
		employee_target_times: { label: (row) => row.validFrom },
	} satisfies DemoRuleMap;
}
