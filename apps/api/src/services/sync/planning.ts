import { canPlanNeed, canPlanVisit, newVisitClient, changedNeedClient } from '@clinks/domain/client-status';
import type { Tx } from '@clinks/db/scope';
import { ApiError } from '../../errors.ts';
import type { Change } from './validation.ts';

const rules = {
	appointments: { target: newVisitClient, allows: canPlanVisit, error: 'error.ws.client_not_plannable' },
	spitex_visit_needs: { target: changedNeedClient, allows: canPlanNeed, error: 'error.ws.client_need_inactive' },
} as const;

/** Status checks use the same row version as the calendar edit. */
export async function checkPlannable(tx: Tx, table: keyof typeof rules, { stored, merged }: Change) {
	const rule = rules[table];
	const partyId = rule.target(stored, merged);
	if (!partyId) return;
	const facet = await tx.selectFrom('client_facets').select('status').where('partyId', '=', partyId).executeTakeFirst();
	const roleEntry = facet
		? null
		: await tx
				.selectFrom('party_roles')
				.select('status')
				.where('partyId', '=', partyId)
				.where('role', '=', 'client')
				.executeTakeFirst();
	if (!rule.allows(facet?.status ?? roleEntry?.status)) throw new ApiError(400, rule.error, { partyId: rule.error });
}
