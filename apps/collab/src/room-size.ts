import { applyUpdate, Doc, encodeStateAsUpdate } from 'yjs';

export const maxRoomBytes = 8 * 1024 * 1024;

/** One reservation per connection: Hocuspocus handles each connection's messages sequentially. */
export class RoomSize {
	readonly #pending = new Map<object, Uint8Array>();
	#estimate: number;

	readonly #document: Doc;
	readonly #limit: number;

	constructor(document: Doc, limit = maxRoomBytes) {
		this.#document = document;
		this.#limit = limit;
		this.#estimate = encodeStateAsUpdate(document).byteLength;
	}

	reserve(connection: object, update: Uint8Array) {
		// Small edits need no additional encoding. Include room for changes to Yjs framing.
		let bytes = this.#estimate + update.byteLength + 64;
		if (bytes > this.#limit) {
			// At the boundary account for duplicate updates, deletes and other connections
			// whose changes have been approved but not yet applied to the live document.
			const candidate = new Doc({ gc: this.#document.gc });
			try {
				applyUpdate(candidate, encodeStateAsUpdate(this.#document));
				for (const pending of this.#pending.values()) applyUpdate(candidate, pending);
				applyUpdate(candidate, update);
				bytes = encodeStateAsUpdate(candidate).byteLength;
			} finally {
				candidate.destroy();
			}
			if (bytes > this.#limit) throw Error('planner room exceeds storage limit');
		}
		this.#estimate = bytes;
		this.#pending.set(connection, update);
	}

	release(connection: object) {
		this.#pending.delete(connection);
	}
}
