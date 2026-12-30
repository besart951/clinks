import { type Tx } from '@clinks/db/scope';
import { canPlanNeed, canPlanVisit } from '@clinks/domain/client-status';
import { ApiError } from '../../errors.ts';

export async function checkClient(tx: Tx, partyId: string, repeat: boolean) {
	const party = await tx.selectFrom('parties').select('archived').where('id', '=', partyId).executeTakeFirst();
	const facet = await tx.selectFrom('client_facets').select('status').where('partyId', '=', partyId).executeTakeFirst();
	const role = await tx
		.selectFrom('party_roles')
		.select('status')
		.where('partyId', '=', partyId)
		.where('role', '=', 'client')
		.executeTakeFirst();
	const status = facet?.status ?? role?.status;
	if (!party || party.archived || (!role && !facet) || !(repeat ? canPlanNeed : canPlanVisit)(status))
		throw new ApiError(400, repeat ? 'error.ws.client_need_inactive' : 'error.ws.client_not_plannable');
}
