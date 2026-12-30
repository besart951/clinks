import type { StoredDocument } from '@clinks/domain/documents';
import type { ColumnType } from 'kysely';
import type { Defaulted, Json, SyncedRow, Timestamp } from './columns.ts';

/** A tenant's own bucket (auth schema): the secret is AES-GCM ciphertext, see apps/api `SecretBox`. */
export interface StorageConfigTable {
	id: string;
	tenantId: string;
	provider: 'infomaniak' | 'cloudflare' | 'custom';
	endpoint: string;
	region: string;
	bucket: string;
	accessKeyId: string;
	secretCiphertext: string;
	secretHint: string;
	pathStyle: boolean;
	locationAcknowledgedAt: Date | null;
	active: Defaulted<boolean>;
	lastCheckAt: Date | null;
	lastCheckOk: boolean | null;
	createdBy: string;
	createdAt: Timestamp;
	updatedAt: Timestamp;
}

export interface DocumentsTables {
	'auth.documentTextQueue': {
		documentId: string;
		tenantId: string;
		queuedAt: Defaulted<Date>;
		lockedUntil: Date | null;
	};
	documentShares: {
		id: string;
		tenantId: string;
		documentId: string;
		createdBy: string | null;
		expiresAt: Date;
		revokedAt: Date | null;
		openCount: Defaulted<number>;
		openedAt: Date | null;
		createdAt: Timestamp;
	};
	documentTrash: SyncedRow & { name: string; folderId: string | null; versionId: string; uploadedBy: string };
	documentVersions: {
		id: string;
		tenantId: string;
		documentId: string;
		objectKey: string;
		objectVersion: string;
		size: number;
		mimeType: string;
		authorId: string;
		/** The tenant's bucket the bytes live in; null for CLinks storage. */
		storageId: ColumnType<string | null, string | null | undefined, string | null>;
		createdAt: Timestamp;
	};
	folders: SyncedRow & {
		name: string;
		parentId: string | null;
	};
	documents: SyncedRow & {
		name: string;
		folderId: string | null;
		mimeType: string;
		size: number;
		dataUrl: string;
		targets: Json<StoredDocument['targets']>;
		uploadedBy: string;
		locked: Defaulted<boolean>;
		searchText: string | null;
	};
	'auth.storageConfigs': StorageConfigTable;
}
