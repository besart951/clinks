/** Gateway changes affect the same cookie, local database and active subscriptions.
 * Run them in request order. A failed change must not block a subsequent sign-out. */
export class SessionChanges {
	#pending = Promise.resolve();
	#revision = 0;

	run<T>(change: () => Promise<T>): Promise<T> {
		this.#revision++;
		const result = this.#pending.then(change);
		this.#pending = result.then(
			() => undefined,
			() => undefined,
		);
		return result;
	}

	/** Read without blocking account changes. Only the most recent read may publish a result. */
	async refresh<T>(read: () => Promise<T | null>, publish: (snapshot: T) => Promise<void>) {
		const revision = ++this.#revision;
		await this.#pending;
		if (revision !== this.#revision) return;
		const snapshot = await read();
		if (snapshot === null || revision !== this.#revision) return;
		await this.run(() => publish(snapshot));
	}
}
