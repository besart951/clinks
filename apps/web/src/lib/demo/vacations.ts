import { vacationCommand } from '@clinks/contracts/vacations';
import { newId } from '@clinks/domain/ids';
import type { AppNotification } from '@clinks/domain/activity';
import { roleGrants } from '@clinks/domain/permissions';
import { startOfWeek } from '@clinks/domain/dates';
import {
	vacationConflict,
	vacationDates,
	vacationInterval,
	vacationBusy,
	type VacationRequest,
} from '@clinks/domain/vacations';
import type { WorkDay } from '@clinks/domain/work-time';
import { stamp, type WorkspaceCache } from '../data/database.ts';
import { appendAudit, type RequestContext } from '../data/repository.ts';
import type { VacationDecision } from '../data/vacations.ts';
import { allowedCaller, mockError } from './repository.ts';
import type { DemoBookingStore } from './booking-state.ts';
import type { DemoRules } from './workspace-tables.ts';

function notice(db: WorkspaceCache, ctx: RequestContext, row: VacationRequest) {
	const { tenantId, status } = row;
	const members = db.table('memberships').filter((m) => m.tenantId === tenantId && m.status === 'active');
	for (const m of members) {
		if (m.userId === ctx.actorId()) continue;
		if (status === 'pending' || status === 'withdrawn') {
			if (!roleGrants(db.table('roles').find((r) => r.id === m.roleId) ?? null, 'time.approve')) continue;
		} else if (m.userId !== row.userId) continue;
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

function check(db: WorkspaceCache, ctx: RequestContext, row: VacationRequest) {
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
export function vacationRules(db: WorkspaceCache, ctx: RequestContext): DemoRules<'vacation_requests'> {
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
			check(db, ctx, row);
		},
		after(_, row) {
			if (row) notice(db, ctx, row);
		},
	};
}

export function demoVacations(db: WorkspaceCache, ctx: RequestContext, bookings: DemoBookingStore): VacationDecision {
	return (command) =>
		db.request(() => {
			const cmd = vacationCommand.parse(command);
			const { tenantId, actorId } = allowedCaller(ctx, cmd.action === 'withdraw' ? 'time.track' : 'time.approve');
			const requests = db.table('vacationRequests');
			const direct = cmd.action === 'direct';
			let row: VacationRequest;
			if (cmd.action === 'direct') {
				const member = db
					.table('memberships')
					.find((m) => m.tenantId === tenantId && m.userId === cmd.input.userId && m.status === 'active');
				if (!member) throw mockError(ctx, 'forbidden', 'error.forbidden');
				row = stamp<VacationRequest>({
					...cmd.input,
					userId: member.userId,
					id: newId(),
					tenantId,
					status: 'pending',
					reason: '',
					decidedAt: null,
					decidedBy: null,
				});
			} else {
				const found = requests.find((r) => r.id === cmd.id && r.tenantId === tenantId);
				if (
					!found ||
					found.revision !== cmd.revision ||
					found.status !== (cmd.action === 'cancel' ? 'approved' : 'pending')
				)
					throw mockError(ctx, 'conflict', 'error.conflict');
				if (cmd.action === 'withdraw' && found.userId !== actorId) throw mockError(ctx, 'forbidden', 'error.forbidden');
				row = found;
			}
			const now = new Date().toISOString();
			const work = db.table('workDays');
			if (cmd.action === 'direct' || cmd.action === 'approve') {
				const days = check(db, ctx, row);
				const { start, end } = vacationInterval(row);
				const conflicts = db
					.table('appointments')
					.filter(
						(a) =>
							a.tenantId === tenantId &&
							a.assigneeId === row.userId &&
							a.status !== 'cancelled' &&
							Date.parse(a.start) < end &&
							Date.parse(a.end) > start,
					).length;
				if (conflicts && !cmd.confirm) return { conflicts, saved: false };
				for (const day of days) {
					const existing = work.find((d) => d.tenantId === tenantId && d.userId === row.userId && d.date === day.date);
					const values = { ...day, kind: 'vacation' as const, vacationRequestId: row.id };
					if (existing) Object.assign(existing, values, { revision: existing.revision + 1, updatedAt: now });
					else
						work.push(stamp<WorkDay>({ ...values, id: newId(), userId: row.userId, tenantId, note: '', extras: [] }));
				}
				if (direct) requests.push(row);
				row.status = 'approved';
			} else if (cmd.action === 'cancel') {
				const linked = work.filter((d) => d.tenantId === tenantId && d.vacationRequestId === row.id);
				if (
					linked.some((d) =>
						db
							.table('workWeeks')
							.some((w) => w.tenantId === tenantId && w.userId === row.userId && w.weekStart === startOfWeek(d.date)),
					)
				)
					throw mockError(ctx, 'conflict', 'error.ws.time.week_locked');
				for (const day of linked) {
					if (!day.note && !day.extras.length) work.splice(work.indexOf(day), 1);
					else {
						day.kind = 'work';
						day.half = false;
						delete day.vacationRequestId;
						day.revision++;
						day.updatedAt = now;
					}
				}
				row.status = 'cancelled';
			} else row.status = cmd.action === 'reject' ? 'rejected' : 'withdrawn';
			row.reason = 'reason' in cmd ? cmd.reason : '';
			row.decidedAt = now;
			row.decidedBy = actorId;
			row.updatedAt = now;
			if (!direct) row.revision++;
			notice(db, ctx, row);
			appendAudit(db, {
				tenantId,
				actorId,
				action: 'vacation_request.' + row.status,
				target: { kind: 'vacation_request', id: row.id, label: row.startsOn },
			});
			bookings.saveVacations(tenantId, vacationBusy(requests.filter((r) => r.tenantId === tenantId)));
			return { conflicts: 0, saved: true };
		}, ['vacationRequests', 'workDays', 'notifications', 'audit']);
}
