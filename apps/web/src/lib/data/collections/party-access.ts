import { canSeePartyRole, canSetPartyRole, type PartyRole, type RoleCheck } from '@clinks/domain/party-roles';
import { ApiError } from '../api-error.ts';
import type { ContactWrite } from '../contact-write.ts';
import type { RequestContext } from '../repository.ts';

export function partyAccess(context: Pick<RequestContext, 'can' | 'booked'>) {
	const roleCheck: RoleCheck = { grants: (p) => context.can(p), booked: (m) => context.booked(m) };
	const seesRole = ({ role }: { role: PartyRole | null }) => role === null || canSeePartyRole(role, roleCheck);
	return { roleCheck, seesRole };
}

export function checkContactRoles(context: Pick<RequestContext, 'can' | 'booked' | 'localize'>, write: ContactWrite) {
	const { roleCheck } = partyAccess(context);
	if (write.changedRoles.some((role) => !canSetPartyRole(role, roleCheck)))
		throw new ApiError('forbidden', context.localize('error.forbidden'));
}
