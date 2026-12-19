import type { RoleCheck } from '@clinks/domain/party-roles';
import type { Tx } from '@clinks/db/scope';
import { ApiError, forbidden } from '../errors.ts';

type Fields = Record<string, unknown>;

/** Who recorded the row; staff write these two tables on their visits, the others of the record take `spitex.write`. */
const authorOf = { vital_signs: 'measuredBy', wound_entries: 'recordedBy' } as const;

const invalid = (field: string) => new ApiError(400, 'error.validation', { [field]: 'error.validation' });

/**
 * Vital signs and wound entries: planners write any; staff only their own, on their own released visit of that
 * client. A wound entry belongs to a wound of the same client. Both the stored row and the change are checked.
 */
export async function careRecordWrite(
	tx: Tx,
	table: 'vital_signs' | 'wound_entries',
	scope: { check: RoleCheck; userId: string },
	rows: { stored: Fields | null; merged: Fields | null },
) {
	const planner = scope.check.grants('spitex.write');
	for (const candidate of [rows.stored, rows.merged]) {
		if (!candidate) continue;
		if (!planner && candidate[authorOf[table]] !== scope.userId) throw forbidden();
		await checkVisit(tx, candidate, { planner, userId: scope.userId });
		if (table === 'wound_entries') await checkWound(tx, candidate);
	}
}

export async function checkVisit(tx: Tx, row: Fields, actor: { planner: boolean; userId: string }) {
	if (typeof row.appointmentId !== 'string') {
		if (actor.planner) return;
		throw invalid('appointmentId');
	}
	const visit = await tx
		.selectFrom('appointments')
		.select(['partyId', 'assigneeId', 'kind', 'published'])
		.where('id', '=', row.appointmentId)
		.executeTakeFirst();
	// A visit the staff member cannot see is not theirs to record on.
	if (!visit && !actor.planner) throw forbidden();
	if (!visit || visit.kind !== 'spitex' || visit.partyId !== row.partyId) throw invalid('appointmentId');
	if (!actor.planner && (visit.assigneeId !== actor.userId || !visit.published)) throw forbidden();
}

async function checkWound(tx: Tx, row: Fields) {
	if (typeof row.woundId !== 'string') throw invalid('woundId');
	const wound = await tx.selectFrom('wounds').select('partyId').where('id', '=', row.woundId).executeTakeFirst();
	if (!wound || wound.partyId !== row.partyId) throw invalid('woundId');
}
