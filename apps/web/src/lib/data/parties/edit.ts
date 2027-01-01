import { type Party } from '@clinks/domain/party';
import { addressScope } from '@clinks/domain/party-addresses';
import { contactPointScope } from '@clinks/domain/party-contact-points';
import { contactableSources } from '@clinks/domain/party-contactable';
import { changes } from '../record-changes.ts';
import type { WorkspaceApi } from '../workspace-api.ts';
import type { PartyView } from './directory.ts';
import { addressChange, contactPointChange, entryWrites } from './entry-changes.ts';
import {
	addressDraft,
	checkPartyForm,
	contactPointDraft,
	formChannels,
	hasAddress,
	organizationDraft,
	partyFormName,
	personDraft,
	personFields,
	type PartyFormValue,
} from './form.ts';
import { newId, type FacetId, type PartyId } from '@clinks/domain/ids';
import type { ContactTables, SaveContact } from '../contact-write.ts';
import { referrerWrites, type ReferrerSelection } from './referrer-selection.ts';
import { changedRoles, roleWrites, unchangedRoles, type ContactRoles } from './role-changes.ts';

type ContactWriter = { saveContact: SaveContact };
export async function createParty(
	api: ContactWriter,
	value: PartyFormValue,
	localize: (key: string) => string,
	roles: ContactRoles = unchangedRoles,
	referrer: ReferrerSelection = { mode: 'none' },
	referrerFacet?: { glnNumber: string; zsrNumber: string; institution: string; specialty: string },
): Promise<Party> {
	checkPartyForm(value, localize);
	const id = newId<PartyId>();
	const party = { kind: value.kind, id };
	const address = addressDraft(party, value.address);
	const assignLabelsAfterRoles = roles.add.length > 0 && value.labels.length > 0;
	return api.saveContact({
		id,
		changedRoles: [...changedRoles(roles), ...(referrer.mode === 'new' ? ['referrer' as const] : [])],
		prepare<Write>(tables: ContactTables<Write>) {
			const writes = [
				tables.parties.prepareCreate(
					{
						kind: value.kind,
						displayName: partyFormName(value),
						language: value.language,
						notes: value.notes,
						labels: assignLabelsAfterRoles ? [] : value.labels,
						newsletterConsentAt: null,
						reminders: true,
						archived: false,
					},
					id,
				),
			];
			writes.push(
				party.kind === 'person'
					? tables.people.prepareCreate(personDraft(id, value), id)
					: tables.organisations.prepareCreate(organizationDraft(id, value), id),
			);
			for (const channel of formChannels) {
				if (value[channel].trim())
					writes.push(tables.points.prepareCreate(contactPointDraft(party, channel, value[channel]), newId()));
			}
			if (hasAddress(address)) writes.push(tables.addresses.prepareCreate(address, newId()));
			writes.push(...roleWrites(tables.roles, id, roles, 'new'));
			// The server checks the role at the point where each label is assigned.
			if (assignLabelsAfterRoles) writes.push(tables.parties.prepareUpdate(id, 1, { labels: value.labels }));
			if (referrerFacet)
				writes.push(tables.referrers.prepareCreate({ partyId: id, ...referrerFacet }, newId<FacetId>()));
			writes.push(...referrerWrites(tables, id, referrer));
			return writes;
		},
	});
}

function profileWrites<Write>(tables: ContactTables<Write>, view: PartyView, value: PartyFormValue): Write[] {
	const { identity } = view.aggregate;
	if (identity.kind === 'person') {
		const { person } = identity;
		const patch = changes(person, personFields(value));
		return patch ? [tables.people.prepareUpdate(person.id, person.revision, patch)] : [];
	}
	const { organization } = identity;
	const patch = changes(organization, { name: value.organizationName.trim() });
	return patch ? [tables.organisations.prepareUpdate(organization.id, organization.revision, patch)] : [];
}

function reachabilityWrites<Write>(
	tables: ContactTables<Write>,
	{ party, aggregate }: PartyView,
	value: PartyFormValue,
) {
	const sources = contactableSources(aggregate);
	const points = formChannels.flatMap((channel) =>
		entryWrites(
			tables.points,
			contactPointChange(party, channel, value[channel], sources[channel]),
			aggregate.contactPoints,
			contactPointScope,
		),
	);
	const addresses = entryWrites(
		tables.addresses,
		addressChange(party, value.address, sources.address),
		aggregate.addresses,
		addressScope,
	);
	return [...points, ...addresses];
}

/** Save only the values the form changed. A stale revision anywhere rolls back the entire edit. */
export async function updateParty(
	api: ContactWriter,
	view: PartyView,
	value: PartyFormValue,
	localize: (key: string) => string,
	roles: ContactRoles = unchangedRoles,
): Promise<Party> {
	const { party } = view;
	const current = { ...value, kind: party.kind };
	checkPartyForm(current, localize);
	const name = partyFormName(current);
	const patch = changes(party, {
		language: current.language,
		notes: current.notes,
		labels: current.labels,
		...(name === view.name ? {} : { displayName: name }),
	});
	return api.saveContact({
		id: party.id,
		changedRoles: changedRoles(roles),
		prepare<Write>(tables: ContactTables<Write>) {
			const writes = roleWrites(tables.roles, party.id, roles, 'existing');
			if (patch) writes.push(tables.parties.prepareUpdate(party.id, party.revision, patch));
			writes.push(...profileWrites(tables, view, current), ...reachabilityWrites(tables, view, current));
			return writes;
		},
	});
}

/**
 * Saves the name, birthday and language decided for a party, whatever is there: after a merge filled the kept
 * party's blanks from the other one, the decision still holds. The records are read now, not taken from a view.
 */
export async function writeDecidedIdentity(
	api: Pick<WorkspaceApi, 'parties' | 'partyPeople' | 'partyOrganizations'>,
	party: Pick<Party, 'id' | 'kind'>,
	value: PartyFormValue,
): Promise<void> {
	if (party.kind === 'person') {
		const person = await api.partyPeople.get(party.id);
		await api.partyPeople.update(person.id, person.revision, personFields(value));
	} else {
		const organization = await api.partyOrganizations.get(party.id);
		await api.partyOrganizations.update(organization.id, organization.revision, {
			name: value.organizationName.trim(),
		});
	}
	const current = await api.parties.get(party.id);
	await api.parties.update(current.id, current.revision, { language: value.language });
}
