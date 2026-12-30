import type { FacetId, PartyRoleId } from '@clinks/domain/ids';
import type { Party } from '@clinks/domain/party';
import type { PartyRole } from '@clinks/domain/party-roles';
import { type SeedContext, add, id } from './context.ts';

export function seedRoles(context: SeedContext, party: Party, roles: readonly PartyRole[], city: string) {
	const { id: partyId, tenantId, kind } = party;
	for (const role of roles) {
		add(context, 'partyRoles', {
			id: id<PartyRoleId>(context),
			tenantId,
			partyId,
			role,
			status: kind === 'person' && role === 'client' ? 'active' : null,
		});
		if (kind === 'person' && role === 'client') {
			add(context, 'clientFacets', {
				id: id<FacetId>(context),
				tenantId,
				partyId,
				status: 'active',
				ahvNumber: '',
				insuranceNumber: '',
				billingMode: 'tiers_payant',
				careLevel: '',
				klvNote: '',
				region: city,
			});
		} else if (kind === 'person' && role === 'patient') {
			add(context, 'patientFacets', {
				id: id<FacetId>(context),
				tenantId,
				partyId,
				ahvNumber: '',
				insuranceNumber: '',
				billingMode: 'tiers_garant',
				referralNote: '',
			});
		} else if (kind === 'organization' && role === 'payer') {
			add(context, 'financeFacets', {
				id: id<FacetId>(context),
				tenantId,
				partyId,
				debtorNumber: '',
				creditorNumber: '',
				iban: '',
				paymentTermDays: 30,
				vatNumber: '',
				billingMode: null,
			});
		}
	}
}
