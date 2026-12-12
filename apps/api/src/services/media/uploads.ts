import { createHash } from 'node:crypto';
import { activeTarget, received, saveBlock, s3, unavailable } from './stores.ts';
import { sql, type Selectable } from 'kysely';
import { mediaPermission, type MediaScope } from '@clinks/domain/media';
import { partBytes, type MediaUploadInput, type MediaUploadView } from '@clinks/contracts/media-uploads';
import type { Database } from '@clinks/db/schema';
import type { Tx } from '@clinks/db/scope';
import type { AccessClaims } from '../../tokens.ts';
import { ApiError } from '../../errors.ts';
import type { Services, Caller } from '../context.ts';
import { withPermission } from '../permissions.ts';
import { audit } from '../audit.ts';
import { uuid } from '../../crypto.ts';

export const maxEncodingAttempts = 3;
export type Upload = Selectable<Database['auth.mediaUploads']>;
const notFound = () => new ApiError(404, 'error.ws.not_found');
const conflict = () => new ApiError(409, 'error.conflict');
export function sourceKey(row: Pick<Upload, 'tenantId' | 'scope' | 'id'>) {
	return `originals/${row.tenantId}/${row.scope}/${row.id}`;
}
function selectJob(tx: Tx, tenantId: string, scope: MediaScope, id: string) {
	return tx
		.selectFrom('auth.mediaUploads')
		.selectAll()
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.where('id', '=', id);
}
function view(row: Upload, receivedParts: MediaUploadView['receivedParts'] = []): MediaUploadView {
	return {
		id: row.id,
		assetId: row.assetId,
		status: row.status,
		sizeBytes: row.sizeBytes,
		failure: row.failure,
		receivedParts,
	};
}
async function status(s: Services, tx: Tx, row: Upload) {
	if (row.status !== 'uploading') return view(row);
	if (row.expiresAt <= s.now()) return { ...view(row), status: 'expired' as const };
	return view(
		row,
		row.storage === 'postgres'
			? await received(tx, row, sourceKey(row))
			: await s3(s).received(sourceKey(row), row.multipartId, row.sizeBytes, row.partChecksums),
	);
}
export function reserveUpload(
	s: Services,
	claims: AccessClaims,
	area: MediaScope,
	input: MediaUploadInput,
	caller: Caller,
) {
	return withPermission(s.db, claims, mediaPermission(area, 'edit'), async (tx, actor) => {
		const { tenantId, userId } = actor;

		await sql`select pg_advisory_xact_lock(hashtextextended(${'media-quota:' + tenantId},0))`.execute(tx);
		const before = await selectJob(tx, tenantId, area, input.id).executeTakeFirst();
		if (before) {
			if (
				before.sizeBytes !== input.sizeBytes ||
				before.mime !== input.mime ||
				before.title !== input.title ||
				before.language !== input.language ||
				(input.assetId && before.assetId !== input.assetId)
			)
				throw conflict();
			return status(s, tx, before);
		}
		const storage = await activeTarget(s, tx, { scope: area, tenantId });
		if (storage === 'postgres' && !s.mediaPostgres) throw unavailable();
		const store = storage === 's3' ? s3(s) : undefined;
		const usage = await sql<{ used: string }>`select media_reserved_bytes() as used`.execute(tx);
		if (Number(usage.rows[0].used) + input.sizeBytes > (s.mediaQuotaBytes ?? 5 * 1024 ** 3))
			throw new ApiError(413, 'error.ws.storage_quota');
		const library = await tx
			.selectFrom('mediaLibraries')
			.select('id')
			.where('tenantId', '=', tenantId)
			.where('scope', '=', area)
			.executeTakeFirst();
		if (!library) throw notFound();
		const assetId = input.assetId ?? uuid();
		if (input.assetId) {
			if (
				!(await tx
					.selectFrom('mediaAssets')
					.select('id')
					.where('scope', '=', area)
					.where('tenantId', '=', tenantId)
					.where('id', '=', assetId)
					.executeTakeFirst())
			)
				throw notFound();
		} else
			await tx
				.insertInto('mediaAssets')
				.values({ id: assetId, scope: area, libraryId: library.id, tenantId })
				.execute();
		const key = sourceKey({ tenantId, scope: area, id: input.id });
		const multipartId = store ? await store.begin(key, input.mime) : uuid();
		try {
			const row = await tx
				.insertInto('auth.mediaUploads')
				.values({
					id: input.id,
					scope: area,
					tenantId,
					assetId,
					libraryId: library.id,
					storage,
					multipartId,
					mime: input.mime,
					title: input.title,
					language: input.language,
					sizeBytes: input.sizeBytes,
					expiresAt: new Date(+s.now() + 86400000),
				})
				.returningAll()
				.executeTakeFirstOrThrow();
			await audit(tx, { action: 'media.upload.opened', tenantId, actorId: userId, target: row.id }, caller);
			return view(row);
		} catch (e) {
			await store?.abort(key, multipartId).catch(() => undefined);
			throw e;
		}
	});
}
export function recentUploads(s: Services, claims: AccessClaims, area: MediaScope) {
	return withPermission(s.db, claims, mediaPermission(area, 'edit'), async (tx, actor) =>
		(
			await tx
				.selectFrom('auth.mediaUploads')
				.selectAll()
				.where('tenantId', '=', actor.tenantId)
				.where('scope', '=', area)
				.orderBy('createdAt', 'desc')
				.limit(50)
				.execute()
		).map((r) => ({ ...view(r), title: r.title, language: r.language, mime: r.mime })),
	);
}
export function getUpload(s: Services, claims: AccessClaims, area: MediaScope, id: string) {
	return withPermission(s.db, claims, mediaPermission(area, 'edit'), async (tx, actor) => {
		const row = await selectJob(tx, actor.tenantId, area, id).executeTakeFirst();
		if (!row) throw notFound();
		return status(s, tx, row);
	});
}
export function uploadPart(
	s: Services,
	claims: AccessClaims,
	area: MediaScope,
	id: string,
	n: number,
	checksum: string,
) {
	return withPermission(s.db, claims, mediaPermission(area, 'edit'), async (tx, actor) => {
		const row = await selectJob(tx, actor.tenantId, area, id).forUpdate().executeTakeFirst();
		if (!row) throw notFound();
		if (row.status !== 'uploading' || row.expiresAt <= s.now()) throw conflict();
		if (!Number.isSafeInteger(n) || n < 1 || n > Math.ceil(row.sizeBytes / partBytes))
			throw new ApiError(400, 'error.validation');
		if (row.partChecksums[n] && row.partChecksums[n] !== checksum) throw new ApiError(409, 'error.media.file_mismatch');
		if (!row.partChecksums[n])
			await tx
				.updateTable('auth.mediaUploads')
				.set({ partChecksums: { ...row.partChecksums, [n]: checksum } })
				.where('id', '=', row.id)
				.execute();
		return {
			url:
				row.storage === 'postgres'
					? null
					: await s3(s).signPart(
							sourceKey(row),
							row.multipartId,
							n,
							Math.min(partBytes, row.sizeBytes - (n - 1) * partBytes),
							checksum,
						),
		};
	});
}
export function queueUpload(
	s: Services,
	claims: AccessClaims,
	area: MediaScope,
	id: string,
	retry: boolean,
	caller: Caller,
) {
	return withPermission(s.db, claims, mediaPermission(area, 'edit'), async (tx, actor) => {
		const row = await selectJob(tx, actor.tenantId, area, id).forUpdate().executeTakeFirst();
		if (!row) throw notFound();
		if (['queued', 'processing', 'ready'].includes(row.status)) return view(row);
		if (row.expiresAt <= s.now() || row.status !== (retry ? 'failed' : 'uploading')) throw conflict();
		if (retry && row.attempts >= maxEncodingAttempts) throw conflict();
		if (retry && row.failure === 'invalid') throw new ApiError(400, 'error.validation');
		if (!retry && row.storage === 'postgres') {
			const parts = await received(tx, row, sourceKey(row));
			if (
				!s.mediaPostgres ||
				parts.length !== Math.ceil(row.sizeBytes / partBytes) ||
				parts.some((p, i) => p.n !== i + 1 || row.partChecksums[p.n] !== p.checksum)
			)
				throw conflict();
		} else if (!retry) await s3(s).finish(sourceKey(row), row.multipartId, row.sizeBytes, row.partChecksums);
		const updated = await tx
			.updateTable('auth.mediaUploads')
			.set({ status: 'queued', failure: null, updatedAt: s.now() })
			.where('id', '=', id)
			.returningAll()
			.executeTakeFirstOrThrow();
		await audit(
			tx,
			{
				action: retry ? 'media.upload.retried' : 'media.upload.queued',
				tenantId: actor.tenantId,
				actorId: actor.userId,
				target: id,
			},
			caller,
		);
		return view(updated);
	});
}

export function putBlock(
	s: Services,
	claims: AccessClaims,
	scope: MediaScope,
	id: string,
	n: number,
	bytes: Uint8Array,
) {
	return withPermission(s.db, claims, mediaPermission(scope, 'edit'), async (tx, actor) => {
		const row = await selectJob(tx, actor.tenantId, scope, id).forUpdate().executeTakeFirst();
		if (!row) throw notFound();
		if (!s.mediaPostgres || row.storage !== 'postgres' || row.status !== 'uploading' || row.expiresAt <= s.now())
			throw conflict();
		if (
			bytes.length !== Math.min(partBytes, row.sizeBytes - (n - 1) * partBytes) ||
			row.partChecksums[n] !== createHash('sha256').update(bytes).digest('base64')
		)
			throw new ApiError(409, 'error.media.file_mismatch');
		await saveBlock(tx, row, sourceKey(row), n, bytes);
	});
}
