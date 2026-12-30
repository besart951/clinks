import { type VersionUpload } from '@clinks/contracts/documents';
import { type Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { uuid } from '../../crypto.ts';
import { ApiError, forbidden } from '../../errors.ts';
import { enforceRateLimit } from '../../rate-limit.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services } from '../context.ts';
import { withPermission, type MemberScope } from '../permissions.ts';
import type { DocumentStore } from '../ports/document-stores.ts';
import { checkCapacity, documentUsage } from './capacity.ts';
import { restoreTrash } from './trash.ts';
import { saveUpload, validateDocument, type UploadSource } from './uploads.ts';
import { getVersion, objectKey, required } from './versions.ts';
type FileDependencies = Pick<Services, 'db' | 'stores' | 'limiter' | 'now'>;

export class FileService {
	readonly #services: FileDependencies;
	constructor(services: FileDependencies) {
		this.#services = services;
	}
	usage(claims: AccessClaims) {
		return withPermission(this.#services.db, claims, 'documents.read', (tx, scope) =>
			documentUsage(tx, scope.tenantId),
		);
	}
	trash(claims: AccessClaims) {
		return withPermission(this.#services.db, claims, 'documents.write', (tx) =>
			tx.selectFrom('documentTrash').select(['id', 'name']).orderBy('createdAt', 'desc').execute(),
		);
	}
	restore(claims: AccessClaims, id: string, caller: Caller | null) {
		return withPermission(this.#services.db, claims, 'documents.write', async (tx, scope) => {
			await restoreTrash(tx, scope.tenantId, id);
			await audit(
				tx,
				{ action: 'document.restored', tenantId: scope.tenantId, actorId: scope.userId, target: id },
				caller,
			);
			return { id };
		});
	}
	async prepare(claims: AccessClaims, doc: string, input: VersionUpload & { tenantId: string; name: string }) {
		if (claims.tenant_id !== input.tenantId) throw forbidden();
		await enforceRateLimit(this.#services.limiter, 'document-upload:' + claims.sub, 120);
		return withPermission(this.#services.db, claims, 'documents.write', async (tx, scope) => {
			validateDocument(input.name, input.mimeType, input.size);
			const existing = await tx.selectFrom('documents').select('id').where('id', '=', doc).executeTakeFirst();
			if (existing || (await getVersion(tx, doc, doc))) return { url: null };
			const { store } = await this.#services.stores.active(tx, scope.tenantId);
			await checkCapacity(tx, scope.tenantId, input.size, false);
			return {
				url: store
					? await store.upload(objectKey(scope.tenantId, doc, doc), input.size, input.mimeType, input.checksum)
					: null,
			};
		});
	}
	async #withDocument<T>(
		claims: AccessClaims,
		id: string,
		write: boolean,
		work: (tx: Tx, scope: MemberScope, name: string) => Promise<T>,
	) {
		return withPermission(
			this.#services.db,
			claims,
			write ? 'documents.write' : 'documents.read',
			async (tx, scope) => {
				const query = tx.selectFrom('documents').select(['locked', 'name']).where('id', '=', id);
				const doc = await (write ? query.forUpdate() : query).executeTakeFirst();
				if (!doc) throw new ApiError(404, 'error.ws.not_found');
				if (write && doc.locked) throw new ApiError(400, 'error.validation');
				return work(tx, scope, doc.name);
			},
		);
	}
	list(claims: AccessClaims, doc: string) {
		return this.#withDocument(claims, doc, false, (tx) =>
			tx
				.selectFrom('documentVersions')
				.select(['id', 'size', 'mimeType', 'createdAt'])
				.where('documentId', '=', doc)
				.orderBy('createdAt', 'desc')
				.execute(),
		);
	}

	#version<T>(
		claims: AccessClaims,
		doc: string,
		id: string,
		use: (store: Pick<DocumentStore, 'download' | 'read'>, key: string, version: string) => Promise<T>,
	) {
		return this.#withDocument(claims, doc, false, async (tx) => {
			const row = await getVersion(tx, doc, id);
			if (!row) throw new ApiError(404, 'error.ws.not_found');
			const store = required(await this.#services.stores.of(tx, row.storageId));
			return use(store, row.objectKey, row.objectVersion);
		});
	}
	download(claims: AccessClaims, doc: string, id: string) {
		return this.#version(claims, doc, id, async (store, key, version) => ({ url: await store.download(key, version) }));
	}
	read(claims: AccessClaims, doc: string, id: string) {
		return this.#version(claims, doc, id, (store, key, version) => store.read(key, version));
	}
	upload(claims: AccessClaims, doc: string, input: VersionUpload) {
		return this.#withDocument(claims, doc, true, async (tx, scope) => {
			await checkCapacity(tx, scope.tenantId, input.size, false);
			const store = required((await this.#services.stores.active(tx, scope.tenantId)).store);
			const id = uuid();
			return {
				id,
				url: await store.upload(objectKey(scope.tenantId, doc, id), input.size, input.mimeType, input.checksum),
			};
		});
	}

	commit(claims: AccessClaims, doc: string, id: string, source: UploadSource, caller: Caller | null) {
		return this.#withDocument(claims, doc, true, async (tx, scope, name) => {
			if (await getVersion(tx, doc, id)) return { id };
			if (id === doc && source.kind !== 'restore') throw new ApiError(400, 'error.validation');
			const fields = await saveUpload(tx, this.#services.stores, scope, { documentId: doc, id, name }, source);
			await tx
				.updateTable('documents')
				.set({
					...fields,

					revision: sql<number>`revision + 1`,
					updatedAt: this.#services.now(),
				})
				.where('id', '=', doc)
				.execute();
			await audit(
				tx,
				{
					action: source.kind === 'restore' ? 'document.restored' : 'document.updated',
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
