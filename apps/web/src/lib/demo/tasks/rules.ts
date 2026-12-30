import { canMoveReportTask } from '@clinks/domain/report-tasks';
import { type RequestContext } from '../../data/repository.ts';
import { mockError } from '../repository.ts';
import type { TableReader } from '../../data/database.ts';
import type { DemoRuleMap } from '../rules.ts';
export function taskRules(db: TableReader, context: RequestContext) {
	return {
		tasks: {
			label: (row) => row.title,
			visible: (row) =>
				!row.reportVisitId ||
				(row.reportRecipientId === context.actorId() &&
					context.booked('spitex') &&
					context.can('spitex.read') &&
					context.can('calendar.read') &&
					db
						.table('appointments')
						.some(
							(visit) =>
								visit.tenantId === row.tenantId &&
								visit.kind === 'spitex' &&
								visit.id === row.reportVisitId &&
								visit.assigneeId === context.actorId(),
						)),
			keeps: (row) => (row.reportVisitId ? mockError(context, 'forbidden', 'error.forbidden') : null),

			check: (before, after, fields) => {
				const changedOwner =
					(before?.reportVisitId ?? null) !== (after.reportVisitId ?? null) ||
					(before?.reportRecipientId ?? null) !== (after.reportRecipientId ?? null);
				if (
					changedOwner ||
					(before?.reportVisitId &&
						(before.reportRecipientId !== context.actorId() || !canMoveReportTask(before.status, after.status, fields)))
				)
					throw mockError(context, 'forbidden', 'error.forbidden');
			},
		},
	} satisfies DemoRuleMap;
}
