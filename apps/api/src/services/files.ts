import { checkCapacity, documentUsage, restoreTrash, validateDocument } from './document-storage.ts';
import { enforceRateLimit } from '../rate-limit.ts';
import { sql } from 'kysely';
import { maxDocumentBytes } from '@clinks/contracts/workspace-schemas';
import { inScope, type Tx } from '@clinks/db/scope';
import { z } from 'zod';
import { ApiError, forbidden } from '../errors.ts';
import { uuid } from '../crypto.ts';
import type { AccessClaims } from '../tokens.ts';
import type { Caller, Services } from './context.ts';
import { requirePermission } from './permissions.ts';
import { audit } from './audit.ts';
import { tenantStores } from './storage.ts';
import type { ObjectStore } from '../object-store.ts';

type Scope = { tenantId: string; userId: string };
const mimeType = z
	.string()
	.regex(/^[\w.+-]+\/[\w.+-]+$/u)
	.max(128);
export const versionUpload = z.object({
	size: z.int().min(1).max(maxDocumentBytes),
	mimeType,
	checksum: z.string().regex(/^[A-Za-z0-9+/]{43}=$/u),
});

function objectKey(tenantId: string, documentId: string, id: string) {
	return `${tenantId}/${documentId}/${id}`;
}
function getVersion(tx: Tx, documentId: string, id: string) {
	return tx
		.selectFrom('documentVersions')
		.selectAll()
		.where('documentId', '=', documentId)
		.where('id', '=', id)
		.executeTakeFirst();
}

/** Store the durable PowerSync upload before its SQL transaction is acknowledged. Never replicate file bytes. */
export async function storeDocument(
	tx: Tx,
	services: Services,
	scope: Scope,
	documentId: string,
	fields: Record<string, unknown>,
	previous: unknown,
) {
	const ref = String(fields.dataUrl);
	if (ref.startsWith('version:')) {
		const saved = await getVersion(tx, documentId, ref.slice(8));
		// A first PUT uses the document id for both the signed key and the durable operation.
		if (!saved && !previous && ref === 'version:' + documentId) {
			const active = await tenantStores(services).active(tx, scope.tenantId);
			const store = required(active.store);
			const key = objectKey(scope.tenantId, documentId, documentId);
			const head = await store.inspect(key);
			if (
				head.size !== fields.size ||
				head.mimeType !== fields.mimeType ||
				!head.size ||
				!head.mimeType ||
				head.size > maxDocumentBytes
			)
				throw new ApiError(400, 'error.validation');
			validateDocument(String(fields.name), head.mimeType, head.size, await store.prefix(key, head.objectVersion));
			await checkCapacity(tx, scope.tenantId, head.size);
			await tx
				.insertInto('documentVersions')
				.values({
					id: documentId,
					documentId,
					tenantId: scope.tenantId,
					authorId: scope.userId,
					objectKey: key,
					objectVersion: head.objectVersion,
					storageId: active.storageId,
					size: head.size,
					mimeType: head.mimeType,
				})
				.execute();
			return { dataUrl: ref };
		}
		if (previous && previous !== ref && ref === 'version:' + documentId && saved && typeof previous === 'string') {
			const latest = await getVersion(tx, documentId, previous.slice(8));
			if (latest) return { dataUrl: previous, size: latest.size, mimeType: latest.mimeType };
		}
		if ((previous && previous !== ref) || !saved || saved.size !== fields.size || saved.mimeType !== fields.mimeType)
			throw new ApiError(400, 'error.validation');
		return { dataUrl: ref };
	}
	const { store, storageId } = await tenantStores(services).active(tx, scope.tenantId);
	if (!store) {
		// Development without S3 retains the original inline representation.
		validateDocument(String(fields.name), String(fields.mimeType), Number(fields.size));
		await checkCapacity(tx, scope.tenantId, Number(fields.size));
		return { dataUrl: ref };
	}
	const match = /^data:[^,]*;base64,([A-Za-z0-9+/]*={0,2})$/u.exec(ref);
	if (!match || !mimeType.safeParse(fields.mimeType).success) throw new ApiError(400, 'error.validation');
	const bytes = Buffer.from(match[1], 'base64');
	if (bytes.length !== fields.size || bytes.length > maxDocumentBytes) throw new ApiError(400, 'error.validation');
	// The first upload uses the document id as its operation id, including on a retry after a lost response.
	const first = await getVersion(tx, documentId, documentId);
	if (first && typeof previous === 'string' && previous.startsWith('version:')) {
		const latest = await getVersion(tx, documentId, previous.slice(8));
		if (!latest) throw new ApiError(409, 'error.conflict');
		return { dataUrl: previous, size: latest.size, mimeType: latest.mimeType };
	}
	validateDocument(String(fields.name), String(fields.mimeType), bytes.length, bytes);
	await checkCapacity(tx, scope.tenantId, bytes.length);
	const id = first ? uuid() : documentId;
	return { dataUrl: await putVersion(tx, { store, storageId }, scope, documentId, id, bytes, String(fields.mimeType)) };
}

/** Puts the bytes into the bucket and records the version; returns the document's `dataUrl` reference. */
async function putVersion(
	tx: Tx,
	{ store, storageId }: { store: ObjectStore; storageId: string | null },
	scope: Scope,
	documentId: string,
	id: string,
	bytes: Uint8Array,
	type: string,
) {
	const key = objectKey(scope.tenantId, documentId, id);
	const objectVersion = await store.put(key, Buffer.from(bytes), type);
	await tx
		.insertInto('documentVersions')
		.values({
			id,
			tenantId: scope.tenantId,
			documentId,
			objectKey: key,
			objectVersion,
			authorId: scope.userId,
			mimeType: type,
			size: bytes.length,
			storageId,
		})
		.execute();
	return 'version:' + id;
}

/**
 * A file the server makes itself (an invoice PDF): one version in the workspace's bucket, or inline in the row when
 * no bucket is configured (development).
 */
export async function storeServerFile(
	tx: Tx,
	services: Services,
	scope: Scope,
	documentId: string,
	bytes: Uint8Array,
	type: string,
): Promise<string> {
	const active = await tenantStores(services).active(tx, scope.tenantId);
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

export class FileService {
	readonly #services: Services;
	constructor(services: Services) {
		this.#services = services;
	}
	async scoped<T>(claims: AccessClaims, write: boolean, work: (tx: Tx, scope: Scope) => Promise<T>) {
		if (!claims.tenant_id) throw forbidden();
		const scope = { tenantId: claims.tenant_id, userId: claims.sub };
		return inScope(this.#services.db, scope, async (tx) => {
			await requirePermission(tx, scope.tenantId, scope.userId, write ? 'documents.write' : 'documents.read');
			return work(tx, scope);
		});
	}
	usage(claims: AccessClaims) {
		return this.scoped(claims, false, (tx, scope) => documentUsage(tx, scope.tenantId));
	}
	trash(claims: AccessClaims) {
		return this.scoped(claims, true, (tx) =>
			tx.selectFrom('documentTrash').select(['id', 'name']).orderBy('createdAt', 'desc').execute(),
		);
	}
	restore(claims: AccessClaims, id: string, caller: Caller | null) {
		return this.scoped(claims, true, async (tx, scope) => {
			await restoreTrash(tx, scope.tenantId, id);
			await audit(
				tx,
				{ action: 'document.restored', tenantId: scope.tenantId, actorId: scope.userId, target: id },
				caller,
			);
			return { id };
		});
	}
	async prepare(
		claims: AccessClaims,
		doc: string,
		input: z.infer<typeof versionUpload> & { tenantId: string; name: string },
	) {
		if (claims.tenant_id !== input.tenantId) throw forbidden();
		await enforceRateLimit(this.#services.limiter, 'document-upload:' + claims.sub, 120);
		return this.scoped(claims, true, async (tx, scope) => {
			validateDocument(input.name, input.mimeType, input.size);
			const existing = await tx.selectFrom('documents').select('id').where('id', '=', doc).executeTakeFirst();
			if (existing || (await getVersion(tx, doc, doc))) return { url: null };
			const { store } = await tenantStores(this.#services).active(tx, scope.tenantId);
			await checkCapacity(tx, scope.tenantId, input.size, false);
			return {
				url: store
					? await store.upload(objectKey(scope.tenantId, doc, doc), input.size, input.mimeType, input.checksum)
					: null,
			};
		});
	}
	async withDocument<T>(
		claims: AccessClaims,
		id: string,
		write: boolean,
		work: (tx: Tx, scope: Scope, current: string, name: string) => Promise<T>,
	) {
		return this.scoped(claims, write, async (tx, scope) => {
			const query = tx.selectFrom('documents').select(['id', 'dataUrl', 'locked', 'name']).where('id', '=', id);
			const doc = await (write ? query.forUpdate() : query).executeTakeFirst();
			if (!doc) throw new ApiError(404, 'error.ws.not_found');
			if (write && doc.locked) throw new ApiError(400, 'error.validation');
			return work(tx, scope, String(doc.dataUrl), doc.name);
		});
	}
	list(claims: AccessClaims, doc: string) {
		return this.withDocument(claims, doc, false, (tx) =>
			tx
				.selectFrom('documentVersions')
				.select(['id', 'size', 'mimeType', 'createdAt'])
				.where('documentId', '=', doc)
				.orderBy('createdAt', 'desc')
				.execute(),
		);
	}
	download(claims: AccessClaims, doc: string, id: string) {
		return this.withDocument(claims, doc, false, async (tx) => {
			const row = await getVersion(tx, doc, id);
			if (!row) throw new ApiError(404, 'error.ws.not_found');
			const store = required(await tenantStores(this.#services).of(tx, row.storageId));
			return { url: await store.download(row.objectKey, row.objectVersion) };
		});
	}
	read(claims: AccessClaims, doc: string, id: string) {
		return this.withDocument(claims, doc, false, async (tx) => {
			const row = await getVersion(tx, doc, id);
			if (!row) throw new ApiError(404, 'error.ws.not_found');
			const store = required(await tenantStores(this.#services).of(tx, row.storageId));
			return store.read(row.objectKey, row.objectVersion);
		});
	}
	upload(claims: AccessClaims, doc: string, input: z.infer<typeof versionUpload>) {
		return this.withDocument(claims, doc, true, async (tx, scope) => {
			await checkCapacity(tx, scope.tenantId, input.size, false);
			const store = required((await tenantStores(this.#services).active(tx, scope.tenantId)).store);
			const id = uuid();
			return {
				id,
				url: await store.upload(objectKey(scope.tenantId, doc, id), input.size, input.mimeType, input.checksum),
			};
		});
	}
	commit(
		claims: AccessClaims,
		doc: string,
		id: string,
		source?: string,
		caller: Caller | null = null,
		fallback?: { bytes: Buffer; mime: string },
	) {
		return this.withDocument(claims, doc, true, async (tx, scope, _current, name) => {
			if (await getVersion(tx, doc, id)) return { id };
			const { store, storageId } = await tenantStores(this.#services).active(tx, scope.tenantId);
			const key = objectKey(scope.tenantId, doc, id);
			const saved = source ? await getVersion(tx, doc, source) : null;
			if (source && !saved) throw new ApiError(404, 'error.ws.not_found');
			if (!saved && id === doc) throw new ApiError(400, 'error.validation');
			if (fallback) {
				if (!mimeType.safeParse(fallback.mime).success) throw new ApiError(400, 'error.validation');
				validateDocument(name, fallback.mime, fallback.bytes.length, fallback.bytes);
				await checkCapacity(tx, scope.tenantId, fallback.bytes.length);
			}
			const object =
				saved ??
				(fallback
					? {
							objectVersion: await required(store).put(key, fallback.bytes, fallback.mime),
							size: fallback.bytes.length,
							mimeType: fallback.mime,
						}
					: await required(store).inspect(key));
			if (object.size === undefined || object.size > maxDocumentBytes || !mimeType.safeParse(object.mimeType).success)
				throw new ApiError(400, 'error.validation');
			const fields = { size: object.size, mimeType: object.mimeType! };
			if (!saved && !fallback) {
				if (!object.size) throw new ApiError(400, 'error.ws.document_empty');
				validateDocument(name, fields.mimeType, fields.size, await required(store).prefix(key, object.objectVersion));
				await checkCapacity(tx, scope.tenantId, fields.size);
			}
			try {
				await tx
					.insertInto('documentVersions')
					.values({
						id,
						tenantId: scope.tenantId,
						authorId: scope.userId,
						documentId: doc,
						objectKey: saved?.objectKey ?? key,
						objectVersion: object.objectVersion,
						// A restore points at the bytes it restores, wherever they live.
						storageId: saved ? saved.storageId : storageId,
						...fields,
					})
					.execute();
			} catch (error) {
				if ((error as { code?: string }).code === '23505') return { id };
				throw error;
			}
			await tx
				.updateTable('documents')
				.set({
					...fields,
					dataUrl: 'version:' + id,
					revision: sql<number>`revision + 1`,
					updatedAt: this.#services.now(),
				})
				.where('id', '=', doc)
				.execute();
			await audit(
				tx,
				{
					action: source ? 'document.restored' : 'document.updated',
					tenantId: scope.tenantId,
					actorId: scope.userId,
					target: doc,
				},
				caller,
			);
			return { id };
		});
	}
}

/** Files need a bucket: CLinks storage (S3_BUCKET) or the tenant's own. */
function required<T>(store: T | undefined): T {
	if (!store) throw new ApiError(503, 'error.internal');
	return store;
}

/** Where a stored document can be fetched: a signed URL for its current version, or its inline data URL. */
export async function documentUrl(tx: Tx, services: Services, documentId: string): Promise<string> {
	const doc = await tx.selectFrom('documents').select('dataUrl').where('id', '=', documentId).executeTakeFirst();
	if (!doc) throw new ApiError(404, 'error.ws.not_found');
	const ref = String(doc.dataUrl);
	if (!ref.startsWith('version:')) return ref;
	const row = await getVersion(tx, documentId, ref.slice(8));
	if (!row) throw new ApiError(404, 'error.ws.not_found');
	return required(await tenantStores(services).of(tx, row.storageId)).download(row.objectKey, row.objectVersion);
}

/** Where a document's bytes can be read without keeping a Postgres transaction open during DNS/S3 I/O. */
export async function documentByteSource(
	tx: Tx,
	services: Services,
	documentId: string,
): Promise<{ read: () => Promise<Uint8Array>; mimeType: string } | null> {
	const doc = await tx
		.selectFrom('documents')
		.select(['dataUrl', 'mimeType'])
		.where('id', '=', documentId)
		.executeTakeFirst();
	if (!doc) return null;
	const ref = String(doc.dataUrl);
	const mimeType = String(doc.mimeType);
	if (ref.startsWith('data:')) {
		const bytes = new Uint8Array(Buffer.from(ref.slice(ref.indexOf(',') + 1), 'base64'));
		return { mimeType, read: async () => bytes };
	}
	if (!ref.startsWith('version:')) return null;
	const row = await getVersion(tx, documentId, ref.slice(8));
	if (!row) return null;
	const storageRow =
		row.storageId === null
			? null
			: await tx.selectFrom('auth.storageConfigs').selectAll().where('id', '=', row.storageId).executeTakeFirst();
	if (row.storageId !== null && !storageRow) return null;
	return {
		mimeType,
		read: async () => {
			const store = required(storageRow ? await tenantStores(services).open(storageRow) : services.objects);
			return store.read(row.objectKey, row.objectVersion);
		},
	};
}

/** The bytes of a document's current version: from the bucket, or decoded when it is kept inline. */
export async function documentBytes(tx: Tx, services: Services, documentId: string): Promise<Uint8Array> {
	const source = await documentByteSource(tx, services, documentId);
	if (!source) throw new ApiError(404, 'error.ws.not_found');
	return source.read();
}

/**
 * Stores a file the server made or received as a document in a top-level folder of that name, created when missing.
 * Accounting records (archived invoices, bank files) are `locked`: not renamed, replaced or deleted (migration 0018).
 */
export async function storeFile(
	tx: Tx,
	services: Services,
	scope: Scope,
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
