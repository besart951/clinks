import type { AppNotification } from '@clinks/domain/activity';
import { newId } from '@clinks/domain/ids';
import { vacationAudience } from '@clinks/domain/vacation-decision';
import { vacationConflict, vacationDates, type VacationRequest } from '@clinks/domain/vacations';
import type { TableReader } from '../../data/database.ts';
import { stamp } from '../../data/database.ts';
import { type RequestContext } from '../../data/repository.ts';
import { activeMembers } from '../account/active-members.ts';
import { mockError } from '../repository.ts';
import type { DemoRules } from '../rules.ts';

export function notice(db: TableReader, ctx: RequestContext, row: VacationRequest) {
	const { tenantId, status } = row;
	const approvers = vacationAudience(status) === 'approvers';
	const members = activeMembers(db, tenantId, approvers ? 'time.approve' : null);
	for (const m of members) {
		if (m.userId === ctx.actorId() || (!approvers && m.userId !== row.userId)) continue;
		db.table('notifications').push(
			stamp<AppNotification>({
				id: newId(),
				tenantId,
				userId: m.userId,
				kind: 'system',
				read: false,
				href: '/time?view=vacations',
				message: { key: `ui.ws.vacation.notice_${status}`, params: {} },
			}),
		);
	}
}

export function checkDates(db: TableReader, ctx: RequestContext, row: VacationRequest) {
	const mine = (d: { tenantId: string; userId: string }) => d.tenantId === row.tenantId && d.userId === row.userId;
	const days = vacationDates(row, db.table('workAccounts').filter(mine));
	const problem = vacationConflict(
		days,
		db.table('workDays').filter(mine),
		db.table('workWeeks').filter(mine),
		db.table('workBlocks').filter(mine),
	);
	if (problem) throw mockError(ctx, 'conflict', problem);
	if (
		db
			.table('vacationRequests')
			.some(
				(r) =>
					mine(r) &&
					r.id !== row.id &&
					['pending', 'approved'].includes(r.status) &&
					r.startsOn <= row.endsOn &&
					r.endsOn >= row.startsOn,
			)
	)
		throw mockError(ctx, 'conflict', 'error.ws.vacation.occupied');
	return days;
}
export function vacationRules(db: TableReader, ctx: RequestContext): DemoRules<'vacation_requests'> {
	return {
		touches: ['notifications'],
		label: (row) => row.startsOn,
		keeps: () => mockError(ctx, 'forbidden', 'error.forbidden'),
		check(before, row) {
			if (
				before ||
				row.status !== 'pending' ||
				row.userId !== ctx.actorId() ||
				row.decidedBy ||
				row.decidedAt ||
				row.reason
			)
				throw mockError(ctx, 'forbidden', 'error.forbidden');
			checkDates(db, ctx, row);
		},
		after(_, row) {
			if (row) notice(db, ctx, row);
		},
	};
}
