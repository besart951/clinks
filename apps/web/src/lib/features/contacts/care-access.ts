import { canSeeFacet, canSetFacet } from '@clinks/domain/party-facets';
import type { PartyRole, RoleCheck } from '@clinks/domain/party-roles';
import type { CareFacet } from '../physio/patient-fields.ts';

/** Each dossier keeps its own access rights, even for contacts with both care roles. */
export function careAccess(roles: readonly PartyRole[], facet: CareFacet, check: RoleCheck) {
	if (!roles.includes(facet) || !canSeeFacet(facet, check)) return 'hidden';
	return canSetFacet(facet, check) ? 'edit' : 'readonly';
}
