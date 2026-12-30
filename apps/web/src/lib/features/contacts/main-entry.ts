import {
	type MainEntry,
	type MainEntryStore,
	type ScopeOf,
	scopeMates,
	setMain,
	replaceDepartingMain,
	makeRoomForMain,
	removePrimaryEntry,
} from '../../data/parties/primary-entry.ts';
import { inversePatch } from '../../data/record-changes.ts';
import { ApiError } from '../../data/api-error.ts';
import type { Repository, RecordRemoval } from '@clinks/contracts/repository';
import type { EmploymentId } from '@clinks/domain/ids';
import type { Workspace } from '../../workspace-context.ts';

type MainEntryContext = Pick<Workspace, 'run'>;

/** An entry as a list shows it. */
export type EntryRow<Row> = {
	entry: Row;
	/** Marked as the main entry: only where its scope has other entries, a single entry needs no mark. */
	main: boolean;
	/** Can be made the main entry of its scope. */
	promotable: boolean;
	/** The organisation of the work relationship the entry belongs to. */
	employer: string | null;
};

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
			promotable: choice && !entry.isPrimary,
			employer: entry.employmentId === null ? null : employerOf(entry.employmentId),
		};
	});
}

/**
 * Makes `entry` the main one among `mates`. The previous main entry is demoted here and first: a device that is
 * offline would otherwise show two until the server has demoted one, and the server allows one per scope.
 */
export function makeMainEntry<Row extends MainEntry>(
	workspace: MainEntryContext,
	store: Pick<MainEntryStore<Row>, 'get' | 'update'>,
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
	workspace: MainEntryContext,
	store: MainEntryStore<Row> & RecordRemoval<Row>,
	entry: Row,
	scopeOf: ScopeOf<Row>,
	success: string,
	label?: string,
) {
	return workspace.run(() => removePrimaryEntry(store, entry, scopeOf), {
		success,
		...(label ? { successParams: { field: label } } : {}),
		undo: async () => {
			await makeRoomForMain(store, entry, scopeOf);
			return store.restore(entry);
		},
	});
}

/** Moving an entry changes the main selection in two scopes. Undo also reconciles both scopes. */
export function moveEntry<Row extends MainEntry, Field extends keyof Row>(
	workspace: MainEntryContext & Pick<Workspace, 't'>,
	store: MainEntryStore<Row> & Pick<Repository<Row, unknown, Partial<Pick<Row, Field>>>, 'update'>,
	entry: Row,
	changes: Partial<Pick<Row, Field>>,
	scopeOf: ScopeOf<Row>,
	label: string,
) {
	return workspace.run(
		async () => {
			const moved = await store.update(entry.id, entry.revision, changes);
			await replaceDepartingMain(store, entry, scopeOf);
			return moved;
		},
		{
			success: 'ui.ws.inline.saved',
			successParams: { field: label },
			undo: async (saved) => {
				const moved = await store.get(entry.id);
				const previous = inversePatch(entry, saved, moved, changes);
				if (!previous || scopeOf(saved) !== scopeOf(moved))
					throw new ApiError('conflict', workspace.t('error.conflict'));
				await makeRoomForMain(store, entry, scopeOf);
				await store.update(entry.id, moved.revision, { ...previous, isPrimary: entry.isPrimary });
				await replaceDepartingMain(store, moved, scopeOf);
			},
		},
	);
}
