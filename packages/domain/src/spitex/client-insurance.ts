import type { PartyId, TenantId } from '../shared/ids.ts';
import type { PartyLink } from '../contacts/party-links.ts';
import { isBillingMode, type ClientFacet } from '../contacts/party-facets.ts';

export const insuranceFields = ['insuranceNumber', 'billingMode', 'payer'] as const;
export type InsuranceField = (typeof insuranceFields)[number];
type Insurance = Pick<ClientFacet, 'insuranceNumber' | 'billingMode'>;

/** The patient pays in tiers garant. Only direct billing to a third party needs its addressable recipient.
 * A missing check is different from an applicable, unfinished check. Never infer absence from hidden fields. */
export function clientInsurance(facet: Insurance | undefined, payerKnown: boolean | null) {
	const checks: { key: InsuranceField; complete: boolean }[] = [
		{ key: 'insuranceNumber', complete: !!facet?.insuranceNumber.trim() },
		{ key: 'billingMode', complete: isBillingMode(facet?.billingMode) },
	];
	if (facet?.billingMode === 'tiers_payant' && payerKnown !== null) checks.push({ key: 'payer', complete: payerKnown });
	return checks;
}

type Link = Pick<PartyLink, 'tenantId' | 'kind' | 'role' | 'partyId' | 'linkedPartyId'>;

/** Reverse links and relationships from a separate Physio file do not designate the Spitex payer. */
export function billingLink(link: Link, tenantId: TenantId) {
	return (
		link.tenantId === tenantId &&
		link.partyId !== link.linkedPartyId &&
		(link.role === null || link.role === 'client') &&
		link.kind === 'insurer'
	);
}

export function linkedPayers(links: readonly Link[], active: ReadonlySet<PartyId>): Set<PartyId> {
	return new Set(links.filter((link) => active.has(link.linkedPartyId)).map((link) => link.partyId));
}
