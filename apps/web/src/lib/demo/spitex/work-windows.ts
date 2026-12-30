import { capacityQuery, saveWindowsInput, type WindowChange } from '@clinks/contracts/spitex-capacity';
import { newId } from '@clinks/domain/ids';
import { byWindow } from '@clinks/domain/spitex-capacity';
import type { TableRequest } from '../../data/database.ts';
import { appendAudit, type RequestContext } from '../../data/repository.ts';
import type { DutyWeekRepository } from '../../data/spitex/capacity.ts';
import { mockError } from '../repository.ts';
import { demoWeek } from './duty-week.ts';
import { planningCaller } from './planning-access.ts';
import { capacityStaff } from './planning-team.ts';

export function demoDutyWeeks(db: TableRequest, ctx: RequestContext): DutyWeekRepository {
	function week(weekStart: string, change?: WindowChange) {
		const { tenantId, actorId } = planningCaller(ctx, change ? 'capacity.write' : 'capacity.read');
		if (!capacityQuery.safeParse({ weekStart }).success) throw mockError(ctx, 'validation', 'error.validation');
		const team = capacityStaff(db, tenantId);
		if (change) {
			const parsed = saveWindowsInput.safeParse(change);
			if (!parsed.success) throw mockError(ctx, 'validation', 'error.validation');
			const member = team.find((m) => m.userId === change.userId);
			if (!member) throw mockError(ctx, 'not_found', 'error.ws.not_found');
			const { userId } = member;
			const shifts = db.table('workWindows');
			const current = shifts.find((w) => w.tenantId === tenantId && w.weekStart === weekStart && w.userId === userId);
			if ((current?.revision ?? 0) !== change.revision) throw mockError(ctx, 'conflict', 'error.conflict');
			const windows = parsed.data.windows.toSorted(byWindow);
			const id = current?.id ?? newId<string>();
			if (current) {
				current.revision++;
				current.windows = windows;
			} else shifts.push({ id, tenantId, userId, weekStart, windows, revision: 1 });
			appendAudit(db, {
				tenantId,
				actorId,
				action: 'spitex.windows.updated',
				target: { kind: 'plan', id, label: weekStart },
			});
		}

		return demoWeek(db, tenantId, weekStart, team);
	}
	return {
		get: (start) => db.request(() => week(start)),
		save: (change) => db.request(() => week(change.weekStart, change), ['workWindows', 'audit']),
	};
}
