import type { Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import type { Area } from '../ports/media-files.ts';
export async function saveBlock(tx: Tx, a: Area, key: string, part: number, bytes: Uint8Array) {
	await sql`insert into auth.media_blocks(tenant_id,scope,object_key,part,bytes) values(${a.tenantId},${a.scope},${key},${part},${Buffer.from(bytes)})
 on conflict(tenant_id,scope,object_key,part) do update set bytes=excluded.bytes,updated_at=now(),revision=auth.media_blocks.revision+1`.execute(
		tx,
	);
}
export async function received(tx: Tx, a: Area, key: string) {
	return (
		await sql<{
			n: number;
			bytes: number;
			checksum: string;
		}>`select part as n,octet_length(bytes) as bytes,encode(sha256(bytes),'base64') as checksum from auth.media_blocks where tenant_id=${a.tenantId} and scope=${a.scope} and object_key=${key} order by part`.execute(
			tx,
		)
	).rows;
}
export async function removeOriginal(tx: Tx, a: Area, key: string) {
	await sql`delete from auth.media_blocks where tenant_id=${a.tenantId} and scope=${a.scope} and object_key=${key}`.execute(
		tx,
	);
}
