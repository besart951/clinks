import type { EmploymentId, PartyId } from '@clinks/domain/ids';
import type { PartyEmployment } from '@clinks/domain/party-employments';
import { byPartyName, type PartyView } from '../../data/parties/directory.ts';
import type { Workspace } from '../../workspace-context.ts';

type ContactEmploymentsContext = Pick<Workspace, 'run'> & {
	readonly api: Pick<Workspace['api'], 'partyEmployments'>;
};

/** A work relationship as a contact's page lists it: with the party at the other end. */
export type EmploymentRow = { employment: PartyEmployment; other: PartyView | undefined };

function otherEnd(contact: PartyView, employment: PartyEmployment): PartyId {
	return employment.personPartyId === contact.id ? employment.organizationPartyId : employment.personPartyId;
}

/** Where a person works, or who works for an organisation. */
export function employmentRows(contact: PartyView, parties: readonly PartyView[]): EmploymentRow[] {
	return contact.aggregate.employments.map((employment) => ({
		employment,
		other: parties.find((party) => party.id === otherEnd(contact, employment)),
	}));
}

/** The parties a new work relationship can name: the other kind, without the ones already named. */
export function employmentCandidates(contact: PartyView, parties: readonly PartyView[]): PartyView[] {
	const taken = new Set(contact.aggregate.employments.map((employment) => otherEnd(contact, employment)));
	return parties
		.filter((party) => party.party.kind !== contact.party.kind && !party.party.archived && !taken.has(party.id))
		.sort(byPartyName);
}

/** Records that a person works for an organisation; a person's first one is their main one. */
export function addEmployment(
	workspace: ContactEmploymentsContext,
	contact: PartyView,
	other: PartyView,
	roleTitle: string,
) {
	const [person, organization] = contact.party.kind === 'person' ? [contact, other] : [other, contact];
	return workspace.run(
		() =>
			workspace.api.partyEmployments.create({
				personPartyId: person.id,
				organizationPartyId: organization.id,
				roleTitle: roleTitle.trim(),
				department: '',
				startDate: null,
				endDate: null,
				isPrimary: !person.aggregate.employments.some((employment) => employment.personPartyId === person.id),
			}),
		{ success: 'ui.ws.employment.added' },
	);
}

export function removeEmployment(workspace: ContactEmploymentsContext, employment: PartyEmployment) {
	const api = workspace.api.partyEmployments;
	return workspace.run(() => api.remove(employment.id), {
		success: 'ui.ws.employment.removed',
		undo: () => api.restore(employment),
	});
}

/** The organisation of one of the contact's work relationships, to name what an entry bound to it belongs to. */
export function employerName(contact: PartyView, parties: readonly PartyView[], employmentId: EmploymentId): string {
	const employment = contact.aggregate.employments.find((candidate) => candidate.id === employmentId);
	return parties.find((party) => party.id === employment?.organizationPartyId)?.name ?? '…';
}
