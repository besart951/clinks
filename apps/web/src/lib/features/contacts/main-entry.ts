import type { Repository, VersionedRecord } from '@clinks/contracts/repository';
import type { EmploymentId } from '@clinks/domain/ids';
import type { Workspace } from '../../workspace.svelte.ts';

/**
 * A record a party has several of, one of them the main one per scope: a contact point (per channel and context)
 * or an address (per context).
 */
export type MainEntry = VersionedRecord & { isPrimary: boolean; employmentId: EmploymentId | null };

/** The entries that share one main entry have the same scope. */
export type ScopeOf<Row> = (row: Row) => string;

type MainEntryStore<Row extends MainEntry> = Pick<
	Repository<Row, unknown, { isPrimary: boolean }>,
	'get' | 'update' | 'remove' | 'restore'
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

export function removeEntry<Row extends MainEntry>(
	workspace: Workspace,
	store: MainEntryStore<Row>,
	entry: Row,
	success: string,
) {
	return workspace.run(() => store.remove(entry.id), { success, undo: () => store.restore(entry) });
}
