import type { StorageConfigTable } from '@clinks/db/schema';
import type { Tx } from '@clinks/db/scope';
import type { StorageProblem } from '@clinks/domain/storage';
import type { Selectable } from 'kysely';

export type StorageRow = Selectable<StorageConfigTable>;

export interface DocumentStore {
	check(webOrigin: string): Promise<StorageProblem[]>;
	put(key: string, bytes: Buffer, mime: string): Promise<string>;
	upload(key: string, size: number, mime: string, checksum: string): Promise<string>;
	inspect(key: string): Promise<{ size: number | undefined; mimeType: string | undefined; objectVersion: string }>;
	prefix(key: string, versionId: string): Promise<Uint8Array>;
	read(key: string, versionId: string): Promise<Uint8Array>;
	download(key: string, versionId: string): Promise<string>;
}

/** New writes use the active store. Each existing version retains the store that received it. */
export interface DocumentStores {
	readonly platform: DocumentStore | undefined;
	active(tx: Tx, tenantId: string): Promise<{ store: DocumentStore | undefined; storageId: string | null }>;
	of(tx: Tx, storageId: string | null): Promise<DocumentStore | undefined>;
	open(row: StorageRow): Promise<DocumentStore>;
}
