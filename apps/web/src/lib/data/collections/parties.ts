import { partyAccess } from './party-access.ts';
import { canSeeFacet } from '@clinks/domain/party-facets';
import { canSeePartyRole } from '@clinks/domain/party-roles';
import type { RequestContext } from '../repository.ts';
import type { RepositoryFactory } from '../workspace-tables.ts';

export function partyCollections(repository: RepositoryFactory, context: Pick<RequestContext, 'can' | 'booked'>) {
	const { roleCheck, seesRole } = partyAccess(context);
	return {
		parties: repository('parties'),
		partyPeople: repository('party_people'),
		partyOrganizations: repository('party_organizations'),
		partyEmployments: repository('party_employments'),
		partyContactPoints: repository('party_contact_points'),
		partyAddresses: repository('party_addresses'),
		partyRoles: repository('party_roles', (row) => canSeePartyRole(row.role, roleCheck)),
		clientFacets: repository('client_facets', () => canSeeFacet('client', roleCheck)),
		patientFacets: repository('patient_facets', () => canSeeFacet('patient', roleCheck)),
		employeeFacets: repository('employee_facets', () => canSeeFacet('employee', roleCheck)),
		financeFacets: repository('finance_facets', () => canSeeFacet('finance', roleCheck)),
		referrerFacets: repository('referrer_facets', () => canSeeFacet('referrer', roleCheck)),
		labelGroups: repository('contact_label_groups', seesRole),
		partyLinks: repository('party_links', seesRole),
		labels: repository('contact_labels', seesRole),
	} as const;
}
