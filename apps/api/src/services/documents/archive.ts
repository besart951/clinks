import { type Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { uuid } from '../../crypto.ts';
import type { Services } from '../context.ts';
import type { MemberScope } from '../permissions.ts';
import { putVersion } from './versions.ts';
/**
 * A file the server makes itself (an invoice PDF): one version in the workspace's bucket, or inline in the row when
 * no bucket is configured (development).
 */
async function storeServerFile(
	tx: Tx,
	services: Pick<Services, 'stores'>,
	scope: MemberScope,
	documentId: string,
	bytes: Uint8Array,
	type: string,
): Promise<string> {
	const active = await services.stores.active(tx, scope.tenantId);
	if (!active.store) return `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;
	return putVersion(
		tx,
		{ store: active.store, storageId: active.storageId },
		scope,
		documentId,
		documentId,
		bytes,
		type,
	);
}

/**
 * Stores a file the server made or received as a document in a top-level folder of that name, created when missing.
 * Accounting records (archived invoices, bank files) are `locked`: not renamed, replaced or deleted (migration 0018).
 */
export async function storeFile(
	tx: Tx,
	services: Pick<Services, 'stores'>,
	scope: MemberScope,
	file: {
		name: string;
		folder: string;
		bytes: Uint8Array;
		type: string;
		targets: { kind: string; id: string }[];
		locked: boolean;
	},
): Promise<string> {
	const documentId = uuid();
	const dataUrl = await storeServerFile(tx, services, scope, documentId, file.bytes, file.type);
	await tx
		.insertInto('documents')
		.values({
			id: documentId,
			tenantId: scope.tenantId,
			name: file.name,
			folderId: await topFolder(tx, scope.tenantId, file.folder),
			mimeType: file.type,
			size: file.bytes.length,
			dataUrl,
			targets: JSON.stringify(file.targets),
			uploadedBy: scope.userId,
			locked: file.locked,
		})
		.execute();
	return documentId;
}

async function topFolder(tx: Tx, tenantId: string, name: string) {
	await sql`SELECT pg_advisory_xact_lock(hashtext(${`folder:${tenantId}:${name}`}))`.execute(tx);
	const existing = await tx
		.selectFrom('folders')
		.select('id')
		.where('name', '=', name)
		.where('parentId', 'is', null)
		.executeTakeFirst();
	if (existing) return existing.id as string;
	const id = uuid();
	await tx.insertInto('folders').values({ id, tenantId, name, parentId: null }).execute();
	return id;
}
