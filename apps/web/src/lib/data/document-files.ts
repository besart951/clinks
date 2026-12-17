import { checksum, directPut, retryTransfer, type Report } from './document-transfer.ts';
import { documentProblem } from '@clinks/domain/documents';
import { newId } from '@clinks/domain/ids';
import type { StoredDocument } from '@clinks/domain/documents';
import { maxDocumentBytes } from '@clinks/contracts/workspace-schemas';
import type { ApiClient } from './api-client.ts';
import type { FileStore, OfflineFiles, Platform } from '../platform/types.ts';
import { ApiError } from './api-error.ts';
import { bytesOf } from './data-url.ts';
export interface DocumentVersion {
	id: string;
	size: number;
	mimeType: string;
	createdAt: string;
}

export type DocumentPreview = StoredDocument & { text: string; file: Blob; source: StoredDocument };

/** A version's copy on the device: a new version is a new key. */
function offlineKey(doc: StoredDocument) {
	return `${doc.id}:${doc.dataUrl}`;
}

export type RemovedFile = { id: string; name: string };
export type CommittedVersion = Pick<DocumentVersion, 'id' | 'mimeType' | 'size'>;

export class DocumentFiles {
	readonly #trash = new Map<string, StoredDocument>();
	usage() {
		return this.#client?.request<{ used: number; limit: number }>('GET', '/documents/usage');
	}
	rememberRemoved(doc: StoredDocument) {
		if (!this.#client) this.#trash.set(doc.id, doc);
	}
	forgetRemoved(id: string) {
		this.#trash.delete(id);
	}
	async trash(tenantId: string) {
		if (this.#client) return this.#client.request<RemovedFile[]>('GET', '/documents/trash');
		return [...this.#trash.values()].filter((doc) => doc.tenantId === tenantId);
	}
	async recover(id: string, restore: (doc: StoredDocument) => Promise<unknown>) {
		if (this.#client) {
			await this.#client.request('POST', '/documents/trash/' + id + '/restore', {});
			return;
		}
		const doc = this.#trash.get(id);
		if (doc) {
			await restore({ ...doc, targets: [] });
			this.#trash.delete(id);
		}
	}

	readonly #client: ApiClient | null;
	readonly #files: FileStore;
	readonly #offline: OfflineFiles;
	readonly #t: (key: string) => string;
	constructor(client: ApiClient | null, platform: Pick<Platform, 'files' | 'offline'>, t: (key: string) => string) {
		this.#client = client;
		this.#files = platform.files;
		this.#offline = platform.offline;
		this.#t = t;
	}
	/** The bytes of the file's current version: the copy on the device when it is kept offline, else downloaded. */
	async blob(doc: StoredDocument) {
		const kept = await this.#offline.get(offlineKey(doc)).catch(() => null);
		if (kept) return new File([kept], doc.name, { type: doc.mimeType });
		return this.#download(doc);
	}
	/** Keeps a copy of the file's current version on the device; files kept inline are there already. */
	async keep(doc: StoredDocument) {
		if (doc.dataUrl.startsWith('data:') || (await this.#offline.get(offlineKey(doc)))) return;
		await this.#offline.put(offlineKey(doc), await this.#download(doc));
	}
	/** Drops the device's copies that are not in `keep` (older versions, files no longer kept offline). */
	async prune(keep: StoredDocument[]) {
		const wanted = new Set(keep.map(offlineKey));
		for (const key of await this.#offline.keys()) if (!wanted.has(key)) await this.#offline.remove(key);
	}
	async #download(doc: StoredDocument) {
		const url = doc.dataUrl.startsWith('version:')
			? (
					await this.#client!.request<{ url: string }>(
						'GET',
						`/documents/${doc.id}/versions/${doc.dataUrl.slice(8)}/download`,
					)
				).url
			: doc.dataUrl;
		const bytes = await bytesOf(url).catch(async () => {
			if (this.#client && doc.dataUrl.startsWith('version:')) {
				const blob = await this.#client.download(`/documents/${doc.id}/versions/${doc.dataUrl.slice(8)}/content`);
				return new Uint8Array(await blob.arrayBuffer());
			}
			throw new ApiError('offline', this.#t('error.ws.offline'));
		});
		return new File([new Uint8Array(bytes)], doc.name, { type: doc.mimeType });
	}
	async preview(doc: StoredDocument): Promise<DocumentPreview> {
		const file = await this.blob(doc);
		return {
			...doc,
			source: doc,
			file,
			dataUrl:
				doc.mimeType.startsWith('image/') && !doc.dataUrl.startsWith('data:')
					? await this.#files.readAsDataUrl(file)
					: doc.dataUrl,
			text: doc.mimeType.startsWith('text/') ? await file.text() : '',
		};
	}
	async save(doc: StoredDocument) {
		this.#files.save(await this.blob(doc), doc.name);
	}
	versions(doc: StoredDocument) {
		return this.#client!.request<DocumentVersion[]>('GET', `/documents/${doc.id}/versions`);
	}
	async restore(doc: StoredDocument, source: DocumentVersion) {
		const { id } = await this.#client!.request<{ id: string }>(
			'POST',
			`/documents/${doc.id}/versions/${newId()}/commit`,
			{ restoreFrom: source.id },
		);
		return { id, size: source.size, mimeType: source.mimeType };
	}
	async replace(doc: StoredDocument, file: File, report: Report = () => {}) {
		if (file.size > maxDocumentBytes) throw new ApiError('validation', this.#t('error.ws.file_too_large'));
		const mimeType = file.type || 'application/octet-stream';
		const bytes = new Uint8Array(await file.arrayBuffer());
		const issue = documentProblem(file.name, mimeType, file.size, bytes);
		if (issue) throw new ApiError('validation', this.#t(issue));
		const base = `/documents/${doc.id}/versions`;
		const client = this.#client!;
		const metadata = { size: file.size, mimeType, checksum: await checksum(bytes) };
		const { url, id } = await retryTransfer(
			() => client.request<{ url: string; id: string }>('POST', base + '/upload', metadata),
			report,
		);
		const direct = await directPut(url, file.slice(0, file.size, mimeType), report);
		const path = base + '/' + id;
		await retryTransfer(() => {
			report({ stage: direct ? 'confirm' : 'relay' });
			return direct
				? client.request('POST', path + '/commit', {})
				: client.request(
						'PUT',
						path + '/content?mime=' + encodeURIComponent(mimeType),
						file.slice(0, file.size, 'application/octet-stream'),
					);
		}, report);
		report({ stage: 'saved' });
		return { id, size: file.size, mimeType };
	}
}
