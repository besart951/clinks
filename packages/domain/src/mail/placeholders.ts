import { computePartyDisplayName, type PartyIdentity, type PartyKind } from '../contacts/party.ts';

/** Placeholders usable in templates, personal mail and campaigns; replaced per recipient. */
export const placeholders = ['vorname', 'nachname', 'firma', 'anrede'] as const;

export type PlaceholderRecipient = {
	kind: PartyKind;
	displayName: string;
	firstName?: string;
	lastName?: string;
};

/** Adapts a `PartyIdentity` to the minimal recipient shape needed for mail placeholders. */
export function placeholderRecipient(identity: PartyIdentity): PlaceholderRecipient {
	const displayName = computePartyDisplayName(identity);
	if (identity.kind === 'organization') {
		return { kind: 'organization', displayName };
	}
	return {
		kind: 'person',
		displayName,
		firstName: identity.person.firstName,
		lastName: identity.person.lastName,
	};
}

/**
 * Fills `{vorname}`, `{nachname}`, `{firma}` (the workspace) and `{anrede}` (the full name or organization) for one
 * recipient; without a party they become empty.
 */
export function fillPlaceholders(text: string, recipient: PlaceholderRecipient | null, company: string): string {
	const values: { [key: string]: string } = {
		vorname: recipient?.firstName ?? '',
		nachname: (recipient?.kind === 'organization' ? recipient.displayName : recipient?.lastName) ?? '',
		firma: company,
		anrede: recipient?.displayName ?? '',
	};
	return text.replace(/\{(vorname|nachname|firma|anrede)\}/g, (_, key: string) => values[key]);
}
