type QueueSource = { getUploadQueueStats(): Promise<{ count: number }> };

/** A foreground check owns its result. Only the newest read may update the
 * indicator shared by the database listener and the connection status. */
export class UploadQueue {
	#latest = 0;
	#count = $state(0);
	#failed = $state(false);

	get count() {
		return this.#count;
	}
	get failed() {
		return this.#failed;
	}
	reset() {
		this.#latest++;
		this.#count = 0;
		this.#failed = false;
	}
	async read(source: QueueSource) {
		const request = ++this.#latest;
		try {
			const { count } = await source.getUploadQueueStats();
			if (request === this.#latest) {
				this.#count = count;
				this.#failed = false;
			}
			return count;
		} catch (error) {
			if (request === this.#latest) this.#failed = true;
			throw error;
		}
	}
	refresh(source: QueueSource) {
		// Background reads report their failure through the indicator.
		void this.read(source).catch(() => {});
	}
}
