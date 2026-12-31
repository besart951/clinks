import { newId, type FacetId, type PartyId, type PartyLinkId } from '@clinks/domain/ids';
import { emptyAddress, validPostcode, type Address } from '@clinks/domain/address';
import { normalizeZsr } from '@clinks/domain/formats';
import { validFacetIdentifier } from '@clinks/domain/party-facets';
import {
	emptyPartyForm,
	partyFormName,
	personDraft,
	organizationDraft,
	addressDraft,
	hasAddress,
	contactPointDraft,
	partyFormErrors,
} from './form.ts';
import { roleWrites } from './role-changes.ts';
import type { ContactTables } from '../contact-write.ts';

export type ReferrerDraft = {
	kind: 'person' | 'organization';
	organizationName: string;
	address: Address;
	firstName: string;
	lastName: string;
	institution: string;
	glnNumber: string;
	zsrNumber: string;
	phone: string;
};
export type ReferrerSelection =
	{ mode: 'none' } | { mode: 'existing'; id: PartyId } | { mode: 'new'; draft: ReferrerDraft };

export function emptyReferrer(): ReferrerDraft {
	return {
		kind: 'person',
		organizationName: '',
		address: emptyAddress(),
		firstName: '',
		lastName: '',
		institution: '',
		glnNumber: '',
		zsrNumber: '',
		phone: '',
	};
}

export function normalizeReferrer(draft: ReferrerDraft): ReferrerDraft {
	return { ...draft, glnNumber: draft.glnNumber.replace(/\s/gu, ''), zsrNumber: normalizeZsr(draft.zsrNumber) };
}

export function referrerErrors(input: ReferrerDraft): Record<string, string> {
	const draft = normalizeReferrer(input);
	const errors: Record<string, string> = {};
	if (draft.kind === 'person' && !draft.lastName.trim()) errors.lastName = 'error.validation';
	if (draft.kind === 'organization' && !draft.organizationName.trim()) errors.organizationName = 'error.validation';
	if (!validPostcode(draft.address.zip, draft.address.country)) errors['address.zip'] = 'error.ws.invalid_zip';
	const contactErrors = partyFormErrors({ ...emptyPartyForm(draft.kind), phone: draft.phone }, (key) => key);
	if (contactErrors.phone) errors.phone = contactErrors.phone;
	if (!validFacetIdentifier.glnNumber(draft.glnNumber.trim())) errors.glnNumber = 'error.ws.facet.gln_number';
	if (!validFacetIdentifier.zsrNumber(draft.zsrNumber.trim())) errors.zsrNumber = 'error.ws.facet.zsr_number';
	return errors;
}

/** Prepare the new referrer and the patient's link in the same contact transaction. */
export function referrerWrites<Write>(
	tables: ContactTables<Write>,
	patientId: PartyId,
	selection: ReferrerSelection,
): Write[] {
	if (selection.mode === 'none') return [];
	const writes: Write[] = [];
	let referrerId: PartyId;
	if (selection.mode === 'existing') referrerId = selection.id;
	else {
		const draft = normalizeReferrer(selection.draft);
		referrerId = newId<PartyId>();
		const value = {
			...emptyPartyForm(draft.kind),
			firstName: draft.firstName,
			lastName: draft.lastName,
			organizationName: draft.organizationName,
			address: draft.address,
		};
		writes.push(
			tables.parties.prepareCreate(
				{
					kind: draft.kind,
					displayName: partyFormName(value),
					language: null,
					notes: '',
					labels: [],
					newsletterConsentAt: null,
					reminders: true,
					archived: false,
				},
				referrerId,
			),
		);
		writes.push(
			draft.kind === 'person'
				? tables.people.prepareCreate(personDraft(referrerId, value), referrerId)
				: tables.organisations.prepareCreate(organizationDraft(referrerId, value), referrerId),
		);
		writes.push(...roleWrites(tables.roles, referrerId, { add: ['referrer'], remove: [] }, 'new'));
		if (draft.phone.trim())
			writes.push(
				tables.points.prepareCreate(
					contactPointDraft({ id: referrerId, kind: draft.kind }, 'phone', draft.phone),
					newId(),
				),
			);
		const address = addressDraft({ id: referrerId, kind: draft.kind }, draft.address);
		if (hasAddress(address)) writes.push(tables.addresses.prepareCreate(address, newId()));
		writes.push(
			tables.referrers.prepareCreate(
				{
					partyId: referrerId,
					glnNumber: draft.glnNumber.trim(),
					zsrNumber: draft.zsrNumber.trim(),
					institution: draft.institution.trim(),
					specialty: '',
				},
				newId<FacetId>(),
			),
		);
	}
	writes.push(
		tables.links.prepareCreate(
			{
				partyId: patientId,
				linkedPartyId: referrerId,
				kind: 'referrer',
				role: 'patient',
				note: '',
			},
			newId<PartyLinkId>(),
		),
	);
	return writes;
}
