import { sql } from 'kysely';
import type { Tx } from '@clinks/db/scope';
import { ApiError } from '../../errors.ts';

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
