import type { StoredDocument } from '@clinks/domain/documents';
import type { OfflineFiles } from '../../platform/types.ts';

type Download = (document: StoredDocument) => Promise<Blob>;

/** Preserve existing file keys so previously retained versions stay available after an update. */
function offlineKey(doc: StoredDocument) {
	return `${doc.id}:${doc.dataUrl}`;
}

/** Only the latest folder selection may publish files. Sign-out waits for writes, never for downloads. */
export class OfflineDocuments {
	#generation = 0;
	#writes = Promise.resolve();

	constructor(private readonly storage: OfflineFiles) {}

	read(doc: StoredDocument) {
		return this.storage.get(offlineKey(doc)).catch(() => null);
	}

	#write(operation: () => Promise<void>) {
		const pending = this.#writes.then(operation);
		// A failed write must not block a later refresh or a sign-out.
		this.#writes = pending.catch(() => undefined);
		return pending;
	}

	clear() {
		this.#generation++;
		return this.#write(() => this.storage.clear());
	}

	async refresh(keep: readonly StoredDocument[], download: Download, active: () => boolean) {
		if (!active()) return;
		const generation = ++this.#generation;
		const current = () => generation === this.#generation && active();
		await this.#writes;
		// A new selection may arrive while the previous version is still being fetched.
		for (const doc of keep) {
			if (!current()) return;
			if (doc.dataUrl.startsWith('data:') || (await this.read(doc))) continue;
			if (!current()) return;
			const blob = await download(doc).catch(() => null);
			if (!blob || !current()) continue;
			await this.#write(async () => {
				if (current()) await this.storage.put(offlineKey(doc), blob);
			}).catch(() => undefined);
		}
		if (!current()) return;
		const wanted = new Set(keep.map(offlineKey));
		await this.#write(async () => {
			for (const key of await this.storage.keys()) {
				if (!current()) return;
				if (!wanted.has(key)) await this.storage.remove(key);
			}
		}).catch(() => undefined);
	}
}
