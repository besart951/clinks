import type { WorkspaceTransition } from '../data/workspace-transition.ts';
import type { SyncStore } from './store.ts';

/** Repositories use this view. Connection management retains its own handle for the queue and disconnect. */
export function workspaceStore(source: SyncStore, transition: Pick<WorkspaceTransition, 'capture'>): SyncStore {
	return {
		async database() {
			const active = transition.capture();
			const db = await active.read(() => source.database());
			return {
				readTransaction: (read) => active.read(() => db.readTransaction(read)),
				writeTransaction: (write) => active.write(() => db.writeTransaction(write)),
			};
		},
	};
}
