import { sql } from 'kysely';
import type { Tx } from '@clinks/db/scope';
import { ApiError } from '../errors.ts';
import { maxDocumentBytes } from '@clinks/contracts/workspace-schemas';
import { documentProblem } from '@clinks/domain/documents';

/** A restored reference does not consume storage again. Count retained versions, including trash. */
export async function documentUsage(tx: Tx, tenantId: string) {
	const quota = await tx
		.selectFrom('tenants')
		.select('documentQuotaBytes')
		.where('id', '=', tenantId)
		.executeTakeFirstOrThrow();
	const result = await sql<{ used: string }>`
 SELECT COALESCE(sum(size),0) AS used FROM (
 SELECT DISTINCT storage_id,object_key,object_version,size FROM document_versions WHERE tenant_id=${tenantId}
 UNION ALL SELECT NULL,NULL,id::text,size FROM documents WHERE tenant_id=${tenantId} AND data_url LIKE 'data:%'
 ) AS physical`.execute(tx);
	return { used: Number(result.rows[0].used), limit: Number(quota.documentQuotaBytes) };
}

export async function checkCapacity(tx: Tx, tenantId: string, bytes: number, lock = true) {
	if (lock) await sql`SELECT pg_advisory_xact_lock(hashtextextended(${tenantId}, 542))`.execute(tx);
	const { used, limit } = await documentUsage(tx, tenantId);
	if (used + bytes > limit) throw new ApiError(400, 'error.ws.document_quota');
}

export function validateDocument(name: string, mime: string, size: number, prefix?: Uint8Array) {
	if (size > maxDocumentBytes) throw new ApiError(400, 'error.ws.file_too_large');
	const problem = documentProblem(name, mime, size, prefix);
	if (problem) throw new ApiError(400, problem);
}

export async function restoreTrash(tx: Tx, tenantId: string, id: string) {
	const row = await tx.selectFrom('documentTrash').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
	if (!row) throw new ApiError(404, 'error.ws.not_found');
	const source = await tx
		.selectFrom('documentVersions')
		.selectAll()
		.where('documentId', '=', id)
		.where('id', '=', row.versionId)
		.executeTakeFirst();
	if (!source) throw new ApiError(404, 'error.ws.not_found');
	const folder = row.folderId
		? await tx.selectFrom('folders').select('id').where('id', '=', row.folderId).executeTakeFirst()
		: null;
	// Removed links may no longer be permitted. Never recreate a share or a link to another record.
	await tx
		.insertInto('documents')
		.values({
			id,
			tenantId,
			name: row.name,
			folderId: folder?.id ?? null,
			uploadedBy: row.uploadedBy,
			targets: '[]',
			size: source.size,
			mimeType: source.mimeType,
			dataUrl: 'version:' + source.id,
		})
		.execute();
}
