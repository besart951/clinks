import type { PartyId, PartyLinkId } from '../shared/ids.ts';
import type { PartyRole } from './party-roles.ts';
import type { TenantOwned } from '../shared/records.ts';

/**
 * Directed relationship between two parties (`linkedPartyId` is the `kind` of `partyId`).
 * Role-scoped links follow the visibility of `role` so sensitive healthcare links never leak into general views.
 */
export const partyLinkKinds = ['relative', 'emergency', 'gp', 'referrer', 'insurer', 'payer', 'guardian'] as const;
export type PartyLinkKind = (typeof partyLinkKinds)[number];

export type PartyLink = TenantOwned<PartyLinkId> & {
	partyId: PartyId;
	linkedPartyId: PartyId;
	kind: PartyLinkKind;
	role: PartyRole | null;
	note: string;
};

export type PartyLinkView = {
	link: PartyLink;
	other: PartyId;
	/** `true` when `other` is the `kind` of `partyId`; `false` when `partyId` is the `kind` of `other`. */
	outgoing: boolean;
};

/** Links exposed to care staff on visits (`emergency` and `gp`). */
export const partyCareKinds = ['emergency', 'gp'] as const satisfies readonly PartyLinkKind[];

/** Link kinds whose target must be an organization party. */
export const organizationOnlyLinkKinds = ['insurer'] as const satisfies readonly PartyLinkKind[];

export function isPartyLinkKind(value: unknown): value is PartyLinkKind {
	return typeof value === 'string' && (partyLinkKinds as readonly string[]).includes(value);
}

export function isPartyCareKind(kind: PartyLinkKind): boolean {
	return (partyCareKinds as readonly PartyLinkKind[]).includes(kind);
}

/** Returns all bidirectional link views involving `partyId`, outgoing links first, ordered by `partyLinkKinds`. */
export function partyLinksOf(partyId: PartyId, links: readonly PartyLink[]): PartyLinkView[] {
	const order = (kind: PartyLinkKind) => partyLinkKinds.indexOf(kind);
	return links
		.filter((link) => link.partyId === partyId || link.linkedPartyId === partyId)
		.map((link) => ({
			link,
			outgoing: link.partyId === partyId,
			other: link.partyId === partyId ? link.linkedPartyId : link.partyId,
		}))
		.sort(
			(left, right) => Number(right.outgoing) - Number(left.outgoing) || order(left.link.kind) - order(right.link.kind),
		);
}

/** Returns the first linked insurer organization `PartyId` for `partyId`, or `null`. */
export function insurerPartyOf(partyId: PartyId, links: readonly PartyLink[]): PartyId | null {
	return links.find((link) => link.partyId === partyId && link.kind === 'insurer')?.linkedPartyId ?? null;
}

/** Chooses the role scope a new link should carry based on the party's roles and the caller's write rights. */
export function partyLinkRoleFor(
	roles: readonly PartyRole[],
	settable: (role: PartyRole) => boolean,
): PartyRole | null {
	return (['client', 'patient'] as const).find((role) => roles.includes(role) && settable(role)) ?? null;
}

/** Two links with different roles remain distinct even between the same parties. */
export function partyLinkKey(link: Pick<PartyLink, 'partyId' | 'linkedPartyId' | 'kind' | 'role'>) {
	return [link.partyId, link.linkedPartyId, link.kind, link.role ?? ''].join('|');
}
