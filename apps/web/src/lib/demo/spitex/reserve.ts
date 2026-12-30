import {
	projectReserve,
	reserveDecisionInput,
	reserveSaveInput,
	type ReserveView,
} from '@clinks/contracts/spitex-reserve';
import { changeReserve, type ReserveCommand } from '@clinks/domain/spitex-reserve';
import type { TableReader, TableRequest } from '../../data/database.ts';
import { appendAudit, type RequestContext } from '../../data/repository.ts';
import type { VisitReserveRepository } from '../../data/spitex/reserve.ts';
import { mockError } from '../repository.ts';
import { MockPlanNotices } from './plan-notices.ts';
import { planningCaller } from './planning-access.ts';
import { eligibleTeam } from './planning-team.ts';

export const reserveTables = ['visitReserves', 'appointments', 'notifications', 'audit'] as const;

/** Read and apply a decision within the same demo database request. */
export function reserveRecord(db: TableReader, ctx: RequestContext, id: string) {
	const { tenantId, actorId } = planningCaller(ctx, 'visits');
	const visit = db
		.table('appointments')
		.find((row) => row.id === id && row.tenantId === tenantId && row.kind === 'spitex');
	if (!visit) throw mockError(ctx, 'not_found', 'error.ws.not_found');
	const reserves = db.table('visitReserves');
	let stored = reserves.find((row) => row.id === id && row.tenantId === tenantId);
	const team = eligibleTeam(db, tenantId);
	const view = () =>
		projectReserve(
			{
				...visit,
				reserveState: visit.reserveState ?? null,
				candidates: stored?.candidates ?? [],
				sourceLabel: stored?.sourceLabel ?? null,
			},
			team,
		);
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
		if (!stored && command.action === 'save') {
			stored = { id, tenantId, candidates: [], sourceLabel: null };
			reserves.push(stored);
		}
		if (stored) stored.candidates = change.candidates;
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

export function demoVisitReserve(db: TableRequest, ctx: RequestContext): VisitReserveRepository {
	function readOrChange(id: string, command?: ReserveCommand): Promise<ReserveView> {
		return db.request(
			() => {
				if (command) {
					const schema = command.action === 'save' ? reserveSaveInput : reserveDecisionInput;
					if (!schema.safeParse(command).success) throw mockError(ctx, 'validation', 'error.validation');
				}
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
