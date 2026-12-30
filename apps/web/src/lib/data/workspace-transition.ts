/** Finish accepted local writes before counting the queue. Hold off new work until
 * the session and SQLite both point at the next tenant. */
export class WorkspaceTransition {
	#generation = 0;
	#changing = false;
	#interrupted = false;
	readonly #writes = new Set<Promise<unknown>>();
	readonly #unavailable: () => Error;

	constructor(unavailable: () => Error) {
		this.#unavailable = unavailable;
	}

	/** Keep an asynchronous handle tied to the workspace that obtained it. */
	capture() {
		const generation = this.#generation;
		const check = () => {
			if (this.#changing || this.#interrupted || generation !== this.#generation) throw this.#unavailable();
		};
		const read = async <T>(operation: () => Promise<T>) => {
			check();
			const result = await operation();
			check();
			return result;
		};
		const write = async <T>(operation: () => Promise<T>) => {
			check();
			const commit = Promise.resolve().then(operation);
			this.#writes.add(commit);
			try {
				return await commit;
			} finally {
				this.#writes.delete(commit);
			}
		};
		return { read, write };
	}

	/** A refused change leaves the previous tenant usable. A failure after the server
	 * has switched needs a successful reconnect or sign-out before any more work. */
	async change<T>(run: (switched: () => void) => Promise<T>): Promise<T> {
		if (this.#changing) throw this.#unavailable();
		this.#changing = true;
		this.#generation++;
		try {
			await Promise.allSettled(this.#writes);
			let switched = false;
			const result = await run(() => {
				switched = true;
				this.#interrupted = true;
			});
			// Returning a pending count or refusing an exit cannot complete a previous handoff.
			if (switched) this.#interrupted = false;
			return result;
		} finally {
			this.#changing = false;
		}
	}
}
