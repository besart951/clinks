import { syncWorkflows, workspaceStreams, type SyncScope, type SyncStream } from '@clinks/domain/sync-demand';

type Source = { syncStream(name: SyncStream): { subscribe(options: { ttl: number }): Promise<Handle> } };
type Handle = { unsubscribe(): void };

/** One handle per stream in this tab. Keep every entitled workflow offline, including cross-module reads. */
export class WorkspaceSubscriptions {
	readonly #handles = new Map<SyncStream, Handle>();
	#tail = Promise.resolve();

	select(database: Source, scope: SyncScope | null) {
		const wanted = new Set(workspaceStreams(scope, syncWorkflows));
		// Access changes and a disconnect may arrive during an asynchronous SDK subscription.
		const job = this.#tail.then(() => this.#apply(database, wanted));
		this.#tail = job.catch(() => {});
		return job;
	}

	async #apply(database: Source, wanted: Set<SyncStream>) {
		for (const [name, handle] of this.#handles) {
			if (wanted.has(name)) continue;
			handle.unsubscribe();
			this.#handles.delete(name);
		}
		// Batch registrations before connecting. Even after an error, wait for every pending handle
		// so the next selection can release it or retry the missing entries.
		const missing = [...wanted].filter((name) => !this.#handles.has(name));
		const results = await Promise.allSettled(
			missing.map(async (name) => {
				// Bridge short reloads while the new tab registers its subscriptions.
				this.#handles.set(name, await database.syncStream(name).subscribe({ ttl: 5 }));
			}),
		);
		const failure = results.find((result) => result.status === 'rejected');
		if (failure) throw failure.reason;
	}
}
