import { isContactLanguage } from '@clinks/domain/contacts';
import { contactableSources, type ContactablePurpose } from '@clinks/domain/party-contactable';
import type { PartyView } from '../../data/parties/directory.ts';
import { formChannels, type FormChannel } from '../../data/parties/form.ts';
import type { Workspace } from '../../workspace-context.ts';
import type { Repository } from '@clinks/contracts/repository';
import { addressScope } from '@clinks/domain/party-addresses';
import { contactPointScope } from '@clinks/domain/party-contact-points';
import {
	addressChange,
	contactPointChange,
	type ContactEntry,
	type EntryChange,
} from '../../data/parties/entry-changes.ts';
import type { MainEntryStore, ScopeOf } from '../../data/parties/primary-entry.ts';
import { readAddress } from '../address/address-field.ts';
import { removeEntry } from './main-entry.ts';
export type ContactFieldsContext = Pick<Workspace, 'patch' | 'run'> & {
	readonly api: Pick<
		Workspace['api'],
		'parties' | 'partyAddresses' | 'partyContactPoints' | 'partyOrganizations' | 'partyPeople'
	>;
};

function isFormChannel(key: string): key is FormChannel {
	return (formChannels as readonly string[]).includes(key);
}

/** One edited row, as `AttributeList` hands it to `onsave`. */
export type FieldEdit = { key: string; value: string; label: string };

function saveEntry<Row extends ContactEntry>(
	workspace: Pick<ContactFieldsContext, 'run' | 'patch'>,
	store: Repository<Row> & MainEntryStore<Row>,
	change: EntryChange<Row>,
	scope: ScopeOf<Row>,
	label: string,
) {
	if (!change) return Promise.resolve(null);
	const success = 'ui.ws.inline.saved';
	switch (change.kind) {
		case 'create':
			return workspace.run(() => store.create(change.draft), { success, successParams: { field: label } });
		case 'update':
			return workspace.patch(store, change.current, change.patch, label);
		case 'remove':
			return removeEntry(workspace, store, change.current, scope, success, label);
	}
}

function saveIdentity(workspace: ContactFieldsContext, view: PartyView, edit: FieldEdit) {
	const { key, value, label } = edit;
	const { api } = workspace;
	const { identity } = view.aggregate;
	if (key === 'organizationName' && identity.kind === 'organization')
		return workspace.patch(api.partyOrganizations, identity.organization, { name: value }, label);
	if ((key === 'firstName' || key === 'lastName') && identity.kind === 'person')
		return workspace.patch(api.partyPeople, identity.person, { [key]: value }, label);
	if (key === 'birthday' && identity.kind === 'person')
		return workspace.patch(api.partyPeople, identity.person, { birthday: value || null }, label);

	return Promise.resolve(null);
}

/**
 * Saves one edited master-data row on the record it was read from: the profile, the party, or the contact point
 * and the address that `purpose` shows. `null` when nothing was saved.
 */
export function savePartyField(
	workspace: ContactFieldsContext,
	view: PartyView,
	edit: FieldEdit,
	purpose: ContactablePurpose = 'general',
): Promise<unknown> {
	const { key, value, label } = edit;
	const { api } = workspace;
	const { party, aggregate } = view;
	if (key === 'notes') return workspace.patch(api.parties, party, { notes: value }, label);
	if (key === 'language')
		return workspace.patch(api.parties, party, { language: isContactLanguage(value) ? value : null }, label);

	if (isFormChannel(key)) {
		const current = contactableSources(aggregate, purpose)[key];
		return saveEntry(
			workspace,
			api.partyContactPoints,
			contactPointChange(party, key, value, current),
			contactPointScope,
			label,
		);
	}
	if (key === 'address') {
		const current = contactableSources(aggregate, purpose).address;
		return saveEntry(
			workspace,
			api.partyAddresses,
			addressChange(party, readAddress(value), current),
			addressScope,
			label,
		);
	}
	return saveIdentity(workspace, view, edit);
}
