import type { Draft, Patch } from '@clinks/contracts/repository';
import type { Address } from '@clinks/domain/address';
import { newId } from '@clinks/domain/ids';
import type { Party } from '@clinks/domain/party';
import type { PartyAddress } from '@clinks/domain/party-addresses';
import type { PartyContactPoint } from '@clinks/domain/party-contact-points';
import type { PendingWrites } from '../contact-write.ts';
import { changes } from '../record-changes.ts';
import { addressDraft, cleanAddress, contactPointDraft, hasAddress, type FormChannel } from './form.ts';
import { nextMain, scopeMates, type ScopeOf } from './primary-entry.ts';

type PartyRef = Pick<Party, 'id' | 'kind'>;
export type ContactEntry = PartyAddress | PartyContactPoint;
export type EntryChange<Row extends ContactEntry> =
	| { kind: 'create'; draft: Draft<Row> }
	| { kind: 'update'; current: Row; patch: Patch<Row> }
	| { kind: 'remove'; current: Row }
	| null;

function plan<Row extends ContactEntry>(
	current: Row | null,
	values: Patch<Row> | null,
	create: () => Draft<Row>,
): EntryChange<Row> {
	if (!values) return current ? { kind: 'remove', current } : null;
	if (!current) return { kind: 'create', draft: create() };
	const patch = changes<Draft<Row>>(current, values);
	return patch ? { kind: 'update', current, patch } : null;
}

/** The full form and each inline editor operate on the very same projected entry. */
export function contactPointChange(
	party: PartyRef,
	channel: FormChannel,
	value: string,
	current: PartyContactPoint | null,
) {
	const next = value.trim();
	return plan<PartyContactPoint>(current, next ? { value: next } : null, () => contactPointDraft(party, channel, next));
}

export function addressChange(party: PartyRef, address: Address, current: PartyAddress | null) {
	const next = cleanAddress({
		...address,
		country: address.country ?? current?.country,
		extra: address.extra ?? current?.extra,
	});
	return plan<PartyAddress>(current, hasAddress(next) ? next : null, () => addressDraft(party, next));
}

export function entryWrites<Row extends ContactEntry, Write>(
	store: PendingWrites<Row, Write, Patch<Row> | Pick<ContactEntry, 'isPrimary'>>,
	change: EntryChange<Row>,
	rows: readonly Row[],
	scopeOf: ScopeOf<Row>,
): Write[] {
	if (!change) return [];
	switch (change.kind) {
		case 'create':
			return [store.prepareCreate(change.draft, newId<Row['id']>())];
		case 'update':
			return [store.prepareUpdate(change.current.id, change.current.revision, change.patch)];
		case 'remove': {
			const { current } = change;
			const writes = [store.prepareRemove(current.id, current.revision)];
			if (current.isPrimary) {
				const replacement = nextMain(scopeMates(rows, scopeOf, scopeOf(current), current.id));
				if (replacement) writes.push(store.prepareUpdate(replacement.id, replacement.revision, { isPrimary: true }));
			}
			return writes;
		}
	}
}
