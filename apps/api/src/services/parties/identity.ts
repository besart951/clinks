import type { LabelId, PartyId } from '@clinks/domain/ids';
import type { Party, PartyIdentity } from '@clinks/domain/party';
import type { Database } from '@clinks/db/schema';
import type { Selectable } from 'kysely';
import { isoOrNull, tenantMeta } from '../row-meta.ts';

type PartyRow = Selectable<Database['parties']>;
export function partyOf(row: PartyRow): Party {
	return {
		...tenantMeta<PartyId>(row),
		kind: row.kind,
		displayName: row.displayName,
		language: row.language,
		notes: row.notes,
		labels: (row.labels ?? []) as LabelId[],
		newsletter: row.newsletter,
		newsletterEmail: row.newsletterEmail,
		newsletterConsentAt: isoOrNull(row.newsletterConsentAt),
		reminders: row.reminders,
		archived: row.archived,
	};
}

export function identityOf(
	row: PartyRow,
	person: Selectable<Database['party_people']> | undefined,
	org: Selectable<Database['party_organizations']> | undefined,
): PartyIdentity {
	const id = row.id as PartyId;
	if (row.kind === 'organization') {
		return {
			kind: 'organization',
			organization: {
				...(org ? tenantMeta<PartyId>(org) : tenantMeta<PartyId>(row)),
				partyId: id,
				name: org?.name ?? row.displayName,
				legalForm: org?.legalForm ?? '',
				uidNumber: org?.uidNumber ?? '',
				vatNumber: org?.vatNumber ?? '',
				industry: org?.industry ?? '',
			},
		};
	}
	return {
		kind: 'person',
		person: {
			...(person ? tenantMeta<PartyId>(person) : tenantMeta<PartyId>(row)),
			partyId: id,
			firstName: person?.firstName ?? '',
			lastName: person?.lastName ?? '',
			salutation: person?.salutation ?? '',
			title: person?.title ?? '',
			birthday: person?.birthday ?? null,
			gender: person?.gender ?? '',
		},
	};
}
