import type { Repository, VersionedRecord } from '@clinks/contracts/repository';
import type { EmploymentId } from '@clinks/domain/ids';
/**
 * A record a party has several of, one of them the main one per scope: a contact point (per channel and context)
 * or an address (per context).
 */
export type MainEntry = VersionedRecord & { partyId: string; isPrimary: boolean; employmentId: EmploymentId | null };

/** The entries that share one main entry have the same scope. */
export type ScopeOf<Row> = (row: Row) => string;

export type MainEntryStore<Row extends MainEntry> = Pick<
	Repository<Row, unknown, { isPrimary: boolean }>,
	'list' | 'get' | 'update'
>;

/** The other entries of `scope`, which share its main entry. */
export function scopeMates<Row extends MainEntry>(
	entries: readonly Row[],
	scopeOf: ScopeOf<Row>,
	scope: string,
	except?: Row['id'],
): Row[] {
	return entries.filter((entry) => entry.id !== except && scopeOf(entry) === scope);
}

/** An entry that joins a scope becomes its main one unless the scope has one. */
export function takesMain(mates: readonly MainEntry[]): boolean {
	return !mates.some((mate) => mate.isPrimary);
}

export async function setMain<Row extends MainEntry>(
	store: Pick<MainEntryStore<Row>, 'get' | 'update'>,
	id: Row['id'],
	isPrimary: boolean,
) {
	const current = await store.get(id);
	if (current.isPrimary !== isPrimary) await store.update(id, current.revision, { isPrimary });
}

async function otherEntries<Row extends MainEntry>(
	store: Pick<MainEntryStore<Row>, 'list'>,
	entry: Row,
	scopeOf: ScopeOf<Row>,
) {
	const scope = scopeOf(entry);
	return store.list((row) => row.partyId === entry.partyId && row.id !== entry.id && scopeOf(row) === scope);
}

export function nextMain<Row extends MainEntry>(others: readonly Row[]) {
	return others.length && takesMain(others) ? others.toSorted((a, b) => a.id.localeCompare(b.id))[0] : null;
}

export async function replaceDepartingMain<Row extends MainEntry>(
	store: MainEntryStore<Row>,
	entry: Row,
	scopeOf: ScopeOf<Row>,
) {
	if (!entry.isPrimary) return;
	const others = await otherEntries(store, entry, scopeOf);
	const replacement = nextMain(others);
	if (replacement) await setMain(store, replacement.id, true);
}

export async function makeRoomForMain<Row extends MainEntry>(
	store: MainEntryStore<Row>,
	entry: Row,
	scopeOf: ScopeOf<Row>,
) {
	if (!entry.isPrimary) return;
	for (const other of await otherEntries(store, entry, scopeOf)) {
		if (other.isPrimary) await setMain(store, other.id, false);
	}
}

export async function removePrimaryEntry<Row extends MainEntry>(
	store: MainEntryStore<Row> & Pick<Repository<Row>, 'remove'>,
	entry: Row,
	scopeOf: ScopeOf<Row>,
) {
	await store.remove(entry.id);
	await replaceDepartingMain(store, entry, scopeOf);
}
