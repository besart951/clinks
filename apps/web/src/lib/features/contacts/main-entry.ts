import type { Repository, VersionedRecord } from '@clinks/contracts/repository';
import type { EmploymentId } from '@clinks/domain/ids';
import type { Workspace } from '../../workspace.svelte.ts';

/**
 * A record a party has several of, one of them the main one per scope: a contact point (per channel and context)
 * or an address (per context).
 */
export type MainEntry = VersionedRecord & { partyId: string; isPrimary: boolean; employmentId: EmploymentId | null };

/** The entries that share one main entry have the same scope. */
export type ScopeOf<Row> = (row: Row) => string;

type MainEntryStore<Row extends MainEntry> = Pick<
	Repository<Row, unknown, { isPrimary: boolean }>,
	'list' | 'get' | 'update' | 'remove' | 'restore'
>;

/** An entry as a list shows it. */
export type EntryRow<Row> = {
	entry: Row;
	/** Marked as the main entry: only where its scope has other entries, a single entry needs no mark. */
	main: boolean;
	/** Can be made the main entry of its scope. */
	promotable: boolean;
	/** The organisation of the work relationship the entry belongs to. Such an entry is shown, not edited. */
	employer: string | null;
};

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

export function entryRows<Row extends MainEntry>(
	entries: readonly Row[],
	scopeOf: ScopeOf<Row>,
	employerOf: (employmentId: EmploymentId) => string,
): EntryRow<Row>[] {
	return entries.map((entry) => {
		const choice = scopeMates(entries, scopeOf, scopeOf(entry), entry.id).length > 0;
		return {
			entry,
			main: choice && entry.isPrimary,
			promotable: choice && !entry.isPrimary && entry.employmentId === null,
			employer: entry.employmentId === null ? null : employerOf(entry.employmentId),
		};
	});
}

async function setMain<Row extends MainEntry>(store: MainEntryStore<Row>, id: Row['id'], isPrimary: boolean) {
	const current = await store.get(id);
	if (current.isPrimary !== isPrimary) await store.update(id, current.revision, { isPrimary });
}

/**
 * Makes `entry` the main one among `mates`. The previous main entry is demoted here and first: a device that is
 * offline would otherwise show two until the server has demoted one, and the server allows one per scope.
 */
export function makeMainEntry<Row extends MainEntry>(
	workspace: Workspace,
	store: MainEntryStore<Row>,
	entry: Row,
	mates: readonly Row[],
) {
	const previous = mates.filter((mate) => mate.isPrimary);
	return workspace.run(
		async () => {
			for (const mate of previous) await setMain(store, mate.id, false);
			await setMain(store, entry.id, true);
		},
		{
			success: 'ui.ws.entry.main_set',
			undo: async () => {
				await setMain(store, entry.id, false);
				for (const mate of previous) await setMain(store, mate.id, true);
			},
		},
	);
}

async function otherEntries<Row extends MainEntry>(store: MainEntryStore<Row>, entry: Row, scopeOf: ScopeOf<Row>) {
	const scope = scopeOf(entry);
	return store.list((row) => row.partyId === entry.partyId && row.id !== entry.id && scopeOf(row) === scope);
}

async function replaceDepartingMain<Row extends MainEntry>(
	store: MainEntryStore<Row>,
	entry: Row,
	scopeOf: ScopeOf<Row>,
) {
	if (!entry.isPrimary) return;
	const others = await otherEntries(store, entry, scopeOf);
	if (others.length && takesMain(others)) {
		others.sort((a, b) => a.id.localeCompare(b.id));
		await setMain(store, others[0].id, true);
	}
}

async function makeRoomForMain<Row extends MainEntry>(store: MainEntryStore<Row>, entry: Row, scopeOf: ScopeOf<Row>) {
	if (!entry.isPrimary) return;
	for (const other of await otherEntries(store, entry, scopeOf)) {
		if (other.isPrimary) await setMain(store, other.id, false);
	}
}

export function removeEntry<Row extends MainEntry>(
	workspace: Workspace,
	store: MainEntryStore<Row>,
	entry: Row,
	scopeOf: ScopeOf<Row>,
	success: string,
) {
	return workspace.run(
		async () => {
			await store.remove(entry.id);
			await replaceDepartingMain(store, entry, scopeOf);
		},
		{
			success,
			undo: async () => {
				await makeRoomForMain(store, entry, scopeOf);
				return store.restore(entry);
			},
		},
	);
}

/** Moving an entry changes the main selection in two scopes. Undo also reconciles both scopes. */
export function moveEntry<Row extends MainEntry, Changes extends Partial<Row>>(
	workspace: Workspace,
	store: MainEntryStore<Row> & Pick<Repository<Row, unknown, Changes>, 'update'>,
	entry: Row,
	changes: Changes,
	scopeOf: ScopeOf<Row>,
	label: string,
) {
	const previous = Object.fromEntries(Object.keys(changes).map((key) => [key, entry[key as keyof Row]])) as Changes;
	return workspace.run(
		async () => {
			const moved = await store.update(entry.id, entry.revision, changes);
			await replaceDepartingMain(store, entry, scopeOf);
			return moved;
		},
		{
			success: 'ui.ws.inline.saved',
			successParams: { field: label },
			undo: async () => {
				const moved = await store.get(entry.id);
				await makeRoomForMain(store, entry, scopeOf);
				await store.update(entry.id, moved.revision, { ...previous, isPrimary: entry.isPrimary });
				await replaceDepartingMain(store, moved, scopeOf);
			},
		},
	);
}
