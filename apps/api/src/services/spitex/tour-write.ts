import type { PlanChange, PlanCommand } from '@clinks/contracts/tour';
import type { Tx } from '@clinks/db/scope';
import { visitMutationFields, type VisitMutation } from '@clinks/domain/tour-changes';
import { uuid } from '../../crypto.ts';
import { audit } from '../audit.ts';
import type { Caller } from '../context.ts';
import { type MemberScope } from '../permissions.ts';
import { conflict } from './plan-conflict.ts';

async function writeSeries(tx: Tx, tenantId: string, partyId: string, { id, revision, values }: PlanChange, now: Date) {
	if (values) {
		const fields = {
			...values,
			weeklyPlan: values.weeklyPlan ? JSON.stringify(values.weeklyPlan) : null,
			durationOnly: !!values.durationOnly,
			weekdays: JSON.stringify(values.weekdays),
		};
		if (revision)
			await tx
				.updateTable('spitex_visit_needs')
				.set({ ...fields, revision: revision + 1, updatedAt: now })
				.where('id', '=', id)
				.execute();
		else
			await tx
				.insertInto('spitex_visit_needs')
				.values({ ...fields, partyId, tenantId, id })
				.execute();
	} else
		await tx
			.updateTable('spitex_visit_needs')
			.set({ retired: true, revision: revision + 1, updatedAt: now })
			.where('id', '=', id)
			.execute();
}

export async function applyPlanChanges(
	tx: Tx,
	scope: MemberScope,
	{ partyId, changes, from }: PlanCommand,
	caller: Caller,
	now: Date,
) {
	const { tenantId } = scope;
	for (const change of changes) {
		const { single, weekOnly, id, revision, effectiveFrom } = change;
		if (!single && !weekOnly) await writeSeries(tx, tenantId, partyId, change, now);
		await audit(
			tx,
			{
				tenantId,
				actorId: scope.userId,
				target: id,
				action: single ? 'appointment.updated' : 'plan.updated',
				meta: { from: effectiveFrom ?? from, revision },
			},
			caller,
		);
	}
	if (changes.some((c) => c.values?.weeklyPlan)) {
		await tx
			.insertInto('auth.weeklyPlanQueue')
			.values({ tenantId, checkAfter: now })
			.onConflict((oc) => oc.column('tenantId').doNothing())
			.execute();
	}
}

export async function applyVisitChanges(
	tx: Tx,
	tenantId: string,
	partyId: string,
	mutations: readonly VisitMutation[],
	zone: string,
	now: Date,
) {
	const inserts = [];
	for (const edit of mutations) {
		const patch = visitMutationFields(edit, zone);
		if (patch.status === 'cancelled') {
			if (!edit.existing) throw conflict();
			await tx
				.updateTable('appointments')
				.set({ ...patch, updatedAt: now })
				.where('id', '=', edit.existing.id)
				.execute();
			continue;
		}
		const { start: startsAt, end: endsAt, ...values } = patch;
		const fields = { ...values, startsAt, endsAt };
		const { existing, change } = edit;
		if (existing)
			await tx
				.updateTable('appointments')
				.set({ ...fields, updatedAt: now })
				.where('id', '=', existing.id)
				.execute();
		else
			inserts.push({
				...fields,
				id: uuid(),
				tenantId,
				partyId,
				seriesId: change.id,
				kind: 'spitex',
				assigneeId: null,
				billedInvoiceId: null,
			});
	}
	for (let i = 0; i < inserts.length; i += 250)
		await tx
			.insertInto('appointments')
			.values(inserts.slice(i, i + 250))
			.execute();
}
