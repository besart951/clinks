import type { ContactRole } from './contact-roles.ts';
import type { ContactId } from './ids.ts';
import type { ContactLink } from './types.ts';

/**
 * How one contact stands to another: «Ruth Keller is the emergency contact of Fritz Baumann». A new kind does not
 * compile until it has its labels in the web app and its place in `careKinds` is decided; the database checks the
 * same list (migration 0041).
 */
export const contactLinkKinds = ['relative', 'emergency', 'gp', 'insurer', 'payer', 'guardian'] as const;
export type ContactLinkKind = (typeof contactLinkKinds)[number];

export function isContactLinkKind(value: unknown): value is ContactLinkKind {
	return typeof value === 'string' && (contactLinkKinds as readonly string[]).includes(value);
}

/** What staff need on a visit: who to call in an emergency and the GP. They get these, and only these, of their clients. */
export const careKinds = ['emergency', 'gp'] as const satisfies readonly ContactLinkKind[];

export function isCareKind(kind: ContactLinkKind): boolean {
	return (careKinds as readonly ContactLinkKind[]).includes(kind);
}

/** Kinds that always point at an organisation: only companies are offered. */
export const companyOnlyKinds = ['insurer'] as const satisfies readonly ContactLinkKind[];

/** A link seen from one contact: the other end and which way it points. */
export interface LinkView {
	link: ContactLink;
	/** The contact at the other end. */
	other: ContactId;
	/** `true`: the other one is the `kind` of this contact (her GP); `false`: this contact is the other's `kind`. */
	outgoing: boolean;
}

/** The links of a contact both ways, its own kinds first in the order of `contactLinkKinds`. */
export function linksOf(contactId: ContactId, links: readonly ContactLink[]): LinkView[] {
	const order = (kind: ContactLinkKind) => contactLinkKinds.indexOf(kind);
	return links
		.filter((link) => link.contactId === contactId || link.linkedId === contactId)
		.map((link) => ({
			link,
			outgoing: link.contactId === contactId,
			other: link.contactId === contactId ? link.linkedId : link.contactId,
		}))
		.sort(
			(left, right) => Number(right.outgoing) - Number(left.outgoing) || order(left.link.kind) - order(right.link.kind),
		);
}

/** The contact's insurer, the first one linked. */
export function insurerOf(contactId: ContactId, links: readonly ContactLink[]): ContactId | null {
	return links.find((link) => link.contactId === contactId && link.kind === 'insurer')?.linkedId ?? null;
}

/**
 * The role a new link of a contact goes with: its client or patient role when the caller may set it, so the GP of a
 * Spitex client stays in Spitex; otherwise none, and it goes with the contacts.
 */
export function linkRoleFor(
	roles: readonly ContactRole[],
	settable: (role: ContactRole) => boolean,
): ContactRole | null {
	return (['client', 'patient'] as const).find((role) => roles.includes(role) && settable(role)) ?? null;
}
