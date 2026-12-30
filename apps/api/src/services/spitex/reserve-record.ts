import { projectReserve } from '@clinks/contracts/spitex-reserve';
import type { Tx } from '@clinks/db/scope';
import type { ReserveCandidate, ReserveCommand, ReserveState } from '@clinks/domain/spitex-reserve';
import { ApiError } from '../../errors.ts';
import { eligibleTeam } from './planning-team.ts';

export async function loadVisitReserve(tx: Tx, tenantId: string, id: string, write: boolean) {
	const query = tx
		.selectFrom('appointments')
		.select(['revision', 'status', 'assigneeId', 'reserveState', 'startsAt', 'endsAt', 'published'])
		.where('id', '=', id)
		.where('tenantId', '=', tenantId)
		.where('kind', '=', 'spitex');
	const visit = await (write ? query.forUpdate() : query.forShare()).executeTakeFirst();
	if (!visit) throw new ApiError(404, 'error.ws.not_found');
	const head = await tx
		.selectFrom('spitexVisitReserves')
		.select('sourceLabel')
		.where('tenantId', '=', tenantId)
		.where('id', '=', id)
		.executeTakeFirst();
	const candidates = await tx
		.selectFrom('spitexReserveCandidates')
		.select(['userId', 'status'])
		.where('tenantId', '=', tenantId)
		.where('appointmentId', '=', id)
		.orderBy('position')
		.execute();
	const team = await eligibleTeam(tx, tenantId);

	const selection = { ...visit, sourceLabel: head?.sourceLabel ?? null, candidates };
	const view = projectReserve(selection, team);
	const current = { ...selection, eligibleUserIds: view.eligibleUserIds };
	return { id, team, current, view, hasHeader: !!head };
}

export type VisitReserveRecord = Awaited<ReturnType<typeof loadVisitReserve>>;

export async function persistReserve(
	tx: Tx,
	tenantId: string,
	record: VisitReserveRecord,
	command: ReserveCommand,
	change: { assigneeId: string | null; reserveState: ReserveState | null; candidates: ReserveCandidate[] },
	now: Date,
) {
	const { id, current, hasHeader } = record;
	if (command.action !== 'claim' || current.candidates.length)
		await saveDecision(tx, tenantId, id, hasHeader, command, change.candidates, now);
	// Only changes of the effective assignee touch the assignee column and its scheduling triggers.
	const revision = current.revision + 1;
	await tx
		.updateTable('appointments')
		.set({
			reserveState: change.reserveState,
			revision,
			updatedAt: now,
			...(current.assigneeId !== change.assigneeId ? { assigneeId: change.assigneeId } : {}),
		})
		.where('id', '=', id)
		.execute();

	return projectReserve({ ...current, ...change, revision }, record.team);
}

async function saveDecision(
	tx: Tx,
	tenantId: string,
	id: string,
	hasHeader: boolean,
	command: ReserveCommand,
	candidates: ReserveCandidate[],
	now: Date,
) {
	if (command.action === 'save') {
		if (!hasHeader) await tx.insertInto('spitexVisitReserves').values({ id, tenantId, sourceLabel: null }).execute();
		await tx.deleteFrom('spitexReserveCandidates').where('appointmentId', '=', id).execute();
		if (candidates.length) {
			await tx
				.insertInto('spitexReserveCandidates')
				.values(candidates.map((candidate, i) => ({ tenantId, appointmentId: id, ...candidate, position: i + 1 })))
				.execute();
		}
	} else {
		await tx
			.updateTable('spitexReserveCandidates')
			.set((eb) => ({
				status: command.action === 'decline' ? 'declined' : 'confirmed',
				revision: eb('revision', '+', 1),
				updatedAt: now,
			}))
			.where('appointmentId', '=', id)
			.where('userId', '=', command.userId)
			.execute();
	}
}
