import type { PlanCommand } from '@clinks/contracts/tour';
import type { Appointment } from '@clinks/domain/appointments';
import type { VisitNeed } from '@clinks/domain/care';
import type { PartyId, TenantId, UserId } from '@clinks/domain/ids';
import { newId, type SeriesId } from '@clinks/domain/ids';
import { matchesSeries, planDelta, visitMutationFields } from '@clinks/domain/tour-changes';
import type { TableReader } from '../../data/database.ts';
import { stamp } from '../../data/database.ts';
import { appendAudit, type RequestContext } from '../../data/repository.ts';
import { mockError } from '../repository.ts';

function changeNeeds(
	needs: VisitNeed[],
	changes: PlanCommand['changes'],
	tenantId: TenantId,
	partyId: PartyId,
	updatedAt: string,
) {
	for (const c of changes) {
		if (c.single || c.weekOnly) continue;
		const need = needs.find((n) => n.id === c.id);
		if (need)
			Object.assign(need, c.values ? { ...c.values, weeklyPlan: c.values.weeklyPlan ?? null } : { retired: true }, {
				updatedAt,
				revision: c.revision + 1,
			});
		else if (c.values) needs.push(stamp<VisitNeed>({ ...c.values, tenantId, partyId, id: c.id as SeriesId }));
	}
}
export function reviseDemoPlan(
	db: TableReader,
	ctx: RequestContext,
	cmd: PlanCommand,
	{ tenantId, actorId, zone }: { tenantId: TenantId; actorId: UserId; zone: string },
	partyId: PartyId,
) {
	const conflict = () => mockError(ctx, 'conflict', 'error.conflict');
	const { changes, from, token } = cmd;
	const needs = db.table('visitNeeds');
	if (!matchesSeries(changes, needs, tenantId, partyId)) throw conflict();
	const rows = db.table('appointments');
	const delta = planDelta(
		changes,
		rows.filter((r) => r.tenantId === tenantId && r.partyId === partyId && r.kind === 'spitex'),
		from,
		zone,
		needs,
	);
	if (!delta || (token !== null && delta.summary.token !== token)) throw conflict();
	if (token === null) return delta.summary;
	const updatedAt = new Date().toISOString();

	changeNeeds(needs, changes, tenantId, partyId, updatedAt);
	for (const edit of delta.mutations) {
		const fields = visitMutationFields(edit, zone);
		if (edit.existing) {
			Object.assign(edit.existing, fields, { updatedAt });
		} else {
			if (fields.status === 'cancelled') throw conflict();
			rows.push(
				stamp<Appointment>({
					...fields,
					id: newId(),
					tenantId,
					partyId,
					kind: 'spitex',
					seriesId: edit.change.id as SeriesId,
					assigneeId: null,
					location: '',
					billedInvoiceId: null,
				}),
			);
		}
	}
	appendAudit(db, {
		tenantId,
		actorId,
		action: 'plan.updated',
		target: { kind: 'plan', id: partyId, label: from },
	});
	return delta.summary;
}
