import { changeReserve, type ReserveCommand } from '@clinks/domain/spitex-reserve';
import type { ReserveView } from '@clinks/contracts/spitex-reserve';
import type { TenantId } from '@clinks/domain/ids';
import { roleGrants } from '@clinks/domain/permissions';
import type { WorkspaceCache } from '../data/database.ts';
import { MockPlanNotices } from './plan-notices.ts';
import { type RequestContext } from '../data/repository.ts';
import { allowedCaller, mockError } from './repository.ts';
import { appendAudit } from '../data/repository.ts';
import type { VisitReserveRepository } from '../data/spitex-reserve.ts';

export function eligibleTeam(db: WorkspaceCache, tenantId: TenantId) {
	const roles = new Map(db.table('roles').map((role) => [role.id, role]));
	return db
		.table('memberships')
		.filter((member) => {
			if (member.tenantId !== tenantId || member.status !== 'active') return false;
			const role = roles.get(member.roleId) ?? null;
			return roleGrants(role, 'spitex.read') || roleGrants(role, 'spitex.own.read');
		})
		.map((member) => member.userId);
}

export const reserveTables = ['visitReserves', 'appointments', 'notifications', 'audit'] as const;

/** Read and apply a decision within the same demo database request. */
export function reserveRecord(db: WorkspaceCache, ctx: RequestContext, id: string) {
	const { tenantId, actorId } = allowedCaller(ctx, 'calendar.write');
	if (!ctx.booked('spitex') || !ctx.can('spitex.read') || !ctx.can('spitex.write'))
		throw mockError(ctx, 'forbidden', 'error.forbidden');
	const visit = db
		.table('appointments')
		.find((row) => row.id === id && row.tenantId === tenantId && row.kind === 'spitex');
	if (!visit) throw mockError(ctx, 'not_found', 'error.ws.not_found');
	const reserves = db.table('visitReserves');
	let stored = reserves.find((row) => row.id === id && row.tenantId === tenantId);
	const team = eligibleTeam(db, tenantId);
	const view = (): ReserveView => ({
		revision: visit.revision,
		candidates: stored?.candidates ?? [],
		sourceLabel: stored?.sourceLabel ?? null,
		eligibleUserIds: team.filter((uid) => uid !== visit.assigneeId),
		confirmedUserId: visit.reserveState === 'confirmed' ? visit.assigneeId : null,
	});

	const current = {
		...view(),
		status: visit.status,
		assigneeId: visit.assigneeId,
		reserveState: visit.reserveState ?? null,
	};
	const decide = (command: ReserveCommand) => {
		const change = changeReserve(current, command);
		if (!change.ok)
			throw change.reason === 'conflict'
				? mockError(ctx, 'conflict', 'error.conflict')
				: mockError(ctx, 'validation', 'error.validation');
		if (!change.changed) return view();
		const before = { ...visit };
		if (!stored) {
			stored = { id, tenantId, candidates: [], sourceLabel: null };
			reserves.push(stored);
		}
		stored.candidates = change.candidates;
		if (visit.assigneeId !== change.assigneeId)
			visit.assigneeId = team.find((uid) => uid === change.assigneeId) ?? null;
		visit.reserveState = change.reserveState;
		visit.updatedAt = new Date().toISOString();
		visit.revision++;
		if (visit.assigneeId !== before.assigneeId) new MockPlanNotices(db, ctx).visitChanged(before, visit);
		appendAudit(db, {
			tenantId,
			actorId,
			action: 'spitex.reserve.' + command.action,
			target: { kind: 'appointment', id, label: visit.title },
		});
		return view();
	};
	return { visit, current, view, decide };
}

export function demoVisitReserve(db: WorkspaceCache, ctx: RequestContext): VisitReserveRepository {
	function readOrChange(id: string, command?: ReserveCommand): Promise<ReserveView> {
		return db.request(
			() => {
				const record = reserveRecord(db, ctx, id);
				return command ? record.decide(command) : record.view();
			},
			command ? reserveTables : [],
		);
	}
	return {
		get: (id) => readOrChange(id),
		save: (id, revision, userIds) => readOrChange(id, { action: 'save', revision, userIds }),
		decide: (id, revision, userId, action) => readOrChange(id, { action, revision, userId }),
	};
}
