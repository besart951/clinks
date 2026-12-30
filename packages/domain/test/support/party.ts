import { newId, type TenantId, type PartyId } from '../../src/shared/ids.ts';
import type { PartyAggregate } from '../../src/contacts/party-contactable.ts';
const ts = '2026-11-30T10:00:00.000Z';

export function personAggregate(
	tenantId: TenantId,
	id: PartyId,
	firstName: string,
	lastName: string,
	email: string,
): PartyAggregate {
	return {
		party: {
			id,
			tenantId,
			revision: 1,
			createdAt: ts,
			updatedAt: ts,
			kind: 'person',
			displayName: `${firstName} ${lastName}`.trim(),
			language: null,
			notes: '',
			labels: [],
			newsletter: 'none',
			newsletterConsentAt: null,
			reminders: true,
			archived: false,
		},
		identity: {
			kind: 'person',
			person: {
				id,
				partyId: id,
				tenantId,
				revision: 1,
				createdAt: ts,
				updatedAt: ts,
				firstName,
				lastName,
				salutation: '',
				title: '',
				birthday: null,
				gender: '',
			},
		},
		roles: [],
		contactPoints: [
			{
				id: newId(),
				tenantId,
				revision: 1,
				createdAt: ts,
				updatedAt: ts,
				partyId: id,
				channel: 'email',
				context: 'private',
				employmentId: null,
				value: email,
				label: '',
				isPrimary: true,
			},
		],
		addresses: [],
		employments: [],
		facets: {},
	};
}
