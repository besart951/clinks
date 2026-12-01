import { contractScopeAccess } from '@clinks/domain/contracts';
import { asTenantSystem, type Tx } from '@clinks/db/scope';
import { canSetFacet, facetKeys, type FacetKey } from '@clinks/domain/party-facets';
import { canSetPartyRole, isPartyRole, type RoleCheck } from '@clinks/domain/party-roles';
import { ApiError, forbidden } from '../errors.ts';

type Scope = { tenantId: string; userId: string };

const facetTables = {
	client: 'client_facets',
	patient: 'patient_facets',
	employee: 'employee_facets',
	finance: 'finance_facets',
	referrer: 'referrer_facets',
} as const satisfies Record<FacetKey, string>;

/**
 * Merging or removing a party takes its roles and facets along. Only who may set every one of them may do that:
 * they are read with the tenant's own view, so a role the caller cannot even see protects the party as well.
 */
export async function assertMaySetRolesAndFacets(tx: Tx, scope: Scope, partyId: string, check: RoleCheck) {
	const allowed = await asTenantSystem(tx, scope, async () => {
		const roles = await tx.selectFrom('party_roles').select('role').where('partyId', '=', partyId).execute();
		if (roles.some((entry) => !isPartyRole(entry.role) || !canSetPartyRole(entry.role, check))) return false;
		for (const facet of facetKeys) {
			if (canSetFacet(facet, check)) continue;
			const held = await tx
				.selectFrom(facetTables[facet])
				.select('id')
				.where('partyId', '=', partyId)
				.executeTakeFirst();
			if (held) return false;
		}
		const contracts = await tx
			.selectFrom('contracts')
			.select('scope')
			.distinct()
			.where((eb) =>
				eb.or([
					eb('partyId', '=', partyId),
					eb('id', 'in', eb.selectFrom('contractSigners').select('contractId').where('partyId', '=', partyId)),
				]),
			)
			.execute();
		return contracts.every(({ scope }) => {
			const access = contractScopeAccess[scope];
			return (!access.module || check.booked(access.module)) && check.grants(access.read) && check.grants(access.write);
		});
	});
	if (!allowed) throw forbidden();
}

/**
 * Removing a party also removes the relationships made for a role (the GP of a Spitex client), on either end: only
 * who may set that role may remove the party.
 */
export async function assertMayRemoveParty(tx: Tx, scope: Scope, partyId: string, check: RoleCheck) {
	await assertMaySetRolesAndFacets(tx, scope, partyId, check);
	const clinicalRecord = await asTenantSystem(tx, scope, () =>
		tx
			.selectFrom('contracts')
			.select('id')
			.where((eb) =>
				eb.or([
					eb('partyId', '=', partyId),
					eb('id', 'in', eb.selectFrom('contractSigners').select('contractId').where('partyId', '=', partyId)),
				]),
			)
			.limit(1)
			.executeTakeFirst(),
	);
	if (clinicalRecord) throw new ApiError(409, 'error.ws.patient_contracts_retained');
	const links = await asTenantSystem(tx, scope, () =>
		tx
			.selectFrom('party_links')
			.select('role')
			.where((eb) => eb.or([eb('partyId', '=', partyId), eb('linkedPartyId', '=', partyId)]))
			.where('role', 'is not', null)
			.execute(),
	);
	if (links.some((link) => !isPartyRole(link.role) || !canSetPartyRole(link.role, check))) throw forbidden();
}
