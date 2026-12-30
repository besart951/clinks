import { partyAddressSchema } from '@clinks/contracts/forms/parties';
import type { Address } from '@clinks/domain/address';
import type { PartyAddressId } from '@clinks/domain/ids';
import {
	addressContexts,
	addressScope as scopeOf,
	type AddressContext,
	type PartyAddress,
} from '@clinks/domain/party-addresses';
import type { PartyView } from '../../data/parties/directory.ts';
import { cleanAddress, defaultContext, hasAddress } from '../../data/parties/form.ts';
import { scopeMates, takesMain } from '../../data/parties/primary-entry.ts';
import { validationError } from '../../data/repository.ts';
import type { Workspace } from '../../workspace-context.ts';
import { employerName } from './contact-employments.ts';
import { EntryEditor, type EntryFields } from './entry-editor.svelte.ts';
import { entryRows, makeMainEntry, moveEntry, removeEntry, type EntryRow } from './main-entry.ts';

type ContactAddressesContext = Pick<Workspace, 'patch' | 'run' | 't'> & {
	readonly api: Pick<Workspace['api'], 'partyAddresses'>;
};

/** What an address is used for; a new context does not compile without its name. */
export const addressContextLabels = {
	private: 'ui.ws.entry_context.private',
	business: 'ui.ws.entry_context.business',
	billing: 'ui.ws.entry_context.billing',
	care: 'ui.ws.entry_context.care',
	mailing: 'ui.ws.entry_context.mailing',
} as const satisfies Record<AddressContext, string>;

/** What the form of an address edits. */
export type AddressDraft = Address & { context: AddressContext; employmentId?: PartyAddress['employmentId'] };

export type AddressRow = EntryRow<PartyAddress>;

/** Every address of a party: by context, the main entry of each first. */
export function addressRows(contact: PartyView, parties: readonly PartyView[]): AddressRow[] {
	const order = (address: PartyAddress) => addressContexts.indexOf(address.context) * 2 + (address.isPrimary ? 0 : 1);
	return entryRows(contact.aggregate.addresses, scopeOf, (id) => employerName(contact, parties, id)).sort(
		(left, right) => order(left.entry) - order(right.entry) || left.entry.id.localeCompare(right.entry.id),
	);
}

/** All addresses of a party: the list, the form for one of them, removing one and choosing the main one. */
export class ContactAddressesModel {
	readonly editor: EntryEditor<PartyAddressId, AddressDraft>;
	#workspace: ContactAddressesContext;
	#contact: () => PartyView;
	#parties: () => readonly PartyView[];

	constructor(workspace: ContactAddressesContext, contact: () => PartyView, parties: () => readonly PartyView[]) {
		this.#workspace = workspace;
		this.#contact = contact;
		this.#parties = parties;
		this.editor = new EntryEditor<PartyAddressId, AddressDraft>({
			blank: () => ({
				context: defaultContext(contact().party.kind),
				street: '',
				houseNumber: '',
				zip: '',
				city: '',
			}),
			check: (draft) => this.#check(draft),
			save: (draft, id) => this.#save(draft, id),
		});
	}

	get rows(): AddressRow[] {
		return addressRows(this.#contact(), this.#parties());
	}

	edit(address: PartyAddress) {
		const { context, street, houseNumber, zip, city, country, extra, employmentId } = address;
		this.editor.edit(address.id, { context, street, houseNumber, zip, city, country, extra, employmentId });
	}

	valueError(address: PartyAddress, value: Address) {
		return Object.values(this.#check({ ...address, ...value }))[0] ?? null;
	}
	saveValue(address: PartyAddress, value: Address) {
		return this.#save({ ...address, ...value }, address.id);
	}
	remove(address: PartyAddress) {
		return removeEntry(
			this.#workspace,
			this.#workspace.api.partyAddresses,
			address,
			scopeOf,
			'ui.ws.party_address.removed',
		);
	}

	makeMain(address: PartyAddress) {
		const mates = scopeMates(this.#addresses, scopeOf, scopeOf(address), address.id);
		return makeMainEntry(this.#workspace, this.#workspace.api.partyAddresses, address, mates);
	}

	get #addresses(): readonly PartyAddress[] {
		return this.#contact().aggregate.addresses;
	}

	#check(draft: AddressDraft): EntryFields {
		const t = (key: string) => this.#workspace.t(key);
		const address = cleanAddress(draft);
		if (!hasAddress(address)) return { street: t('error.ws.address_required') };
		const record = {
			partyId: this.#contact().id,
			context: draft.context,
			employmentId: draft.employmentId ?? null,
			...address,
			isPrimary: false,
		};
		return validationError(partyAddressSchema, record, t)?.fields ?? {};
	}

	#save(draft: AddressDraft, id: PartyAddressId | null): Promise<unknown> {
		const workspace = this.#workspace;
		const api = workspace.api.partyAddresses;
		const address = cleanAddress(draft);
		const scope = scopeOf({ context: draft.context, employmentId: draft.employmentId ?? null });
		const mates = scopeMates(this.#addresses, scopeOf, scope, id ?? undefined);
		if (id === null)
			return workspace.run(
				() =>
					api.create({
						partyId: this.#contact().id,
						context: draft.context,
						employmentId: draft.employmentId ?? null,
						...address,
						isPrimary: takesMain(mates),
					}),
				{ success: 'ui.ws.party_address.added' },
			);
		const current = this.#addresses.find((candidate) => candidate.id === id);
		if (!current) return Promise.resolve(undefined);
		// In another context the address joins other ones: it is their main one only when they have none.
		const moved = scope !== scopeOf(current);
		const parts = (['street', 'houseNumber', 'zip', 'city', 'extra', 'country'] as const).filter(
			(part) => address[part] !== current[part],
		);
		const patch = {
			...Object.fromEntries(parts.map((part) => [part, address[part]])),
			...(moved ? { context: draft.context, employmentId: draft.employmentId ?? null } : {}),
			...(moved && takesMain(mates) !== current.isPrimary ? { isPrimary: takesMain(mates) } : {}),
		};
		if (Object.keys(patch).length === 0) return Promise.resolve(current);
		if (moved) return moveEntry(workspace, api, current, patch, scopeOf, workspace.t('ui.ws.contacts.address'));
		return workspace.patch(api, current, patch, workspace.t('ui.ws.contacts.address'));
	}
}
