import { sql } from 'kysely';
import { inScope, type Tx } from '@clinks/db/scope';
import type { Db } from '@clinks/db/client';
import type { MediaScope } from '@clinks/domain/media';
import type { StorageTarget } from '@clinks/contracts/media-settings';
import { open, readFile } from 'node:fs/promises';
import { ApiError } from '../../errors.ts';
import type { MediaStore } from '../../media-store.ts';
import type { Services } from '../context.ts';

export type Area = { tenantId: string; scope: MediaScope };
export type MediaBackend = Pick<Services, 'db' | 'mediaStorage' | 'mediaPostgres'>;
export type Renditions = Pick<
	MediaStore,
	'toFile' | 'fromFile' | 'remove' | 'removeRendition' | 'renditionBytes' | 'list' | 'write'
>;
export function unavailable() {
	return new ApiError(503, 'error.ws.unavailable');
}
export function s3(s: MediaBackend) {
	if (!s.mediaStorage) throw unavailable();
	return s.mediaStorage;
}
export async function activeTarget(s: MediaBackend, tx: Tx, area: Area) {
	const result = await sql<{
		storage: StorageTarget;
	}>`select storage from auth.media_targets where tenant_id=${area.tenantId} and scope=${area.scope}`.execute(tx);
	return result.rows[0]?.storage ?? (s.mediaStorage ? 's3' : 'postgres');
}
export function selectStore(s: MediaBackend, area: Area, target: StorageTarget): Renditions {
	if (target === 's3') return s3(s);
	if (!s.mediaPostgres) throw unavailable();
	return new PostgresMedia(s.db, area);
}
export async function readRendition(
	s: MediaBackend,
	area: Area,
	source: { provider: string; mirrored: boolean },
	key: string,
) {
	const primary = source.provider === 'ch-s3-hls' ? 's3' : 'postgres';
	try {
		return await selectStore(s, area, primary).renditionBytes(key);
	} catch (e) {
		if (!source.mirrored) throw e;
		return selectStore(s, area, primary === 's3' ? 'postgres' : 's3').renditionBytes(key);
	}
}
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
			checksum: string;
		}>`select part as n,encode(sha256(bytes),'base64') as checksum from auth.media_blocks where tenant_id=${a.tenantId} and scope=${a.scope} and object_key=${key} order by part`.execute(
			tx,
		)
	).rows;
}
export async function removeOriginal(tx: Tx, a: Area, key: string) {
	await sql`delete from auth.media_blocks where tenant_id=${a.tenantId} and scope=${a.scope} and object_key=${key}`.execute(
		tx,
	);
}
class PostgresMedia implements Renditions {
	private db: Db;
	private area: Area;
	constructor(db: Db, area: Area) {
		this.db = db;
		this.area = area;
	}
	private run<T>(fn: (tx: Tx) => Promise<T>) {
		return inScope(this.db, { tenantId: this.area.tenantId, userId: null }, fn);
	}
	async list(prefix: string) {
		return this.run(
			async (tx) =>
				(
					await sql<{
						name: string;
						size: number;
					}>`select substr(object_key,length(${prefix}::text)+1) as name,octet_length(bytes) as size from auth.media_blocks where tenant_id=${this.area.tenantId} and scope=${this.area.scope} and starts_with(object_key,${prefix}) order by object_key`.execute(
						tx,
					)
				).rows,
		);
	}
	async remove(key: string) {
		await this.run((tx) => removeOriginal(tx, this.area, key));
	}
	async removeRendition(prefix: string) {
		await this.run((tx) =>
			sql`delete from auth.media_blocks where tenant_id=${this.area.tenantId} and scope=${this.area.scope} and starts_with(object_key,${prefix})`.execute(
				tx,
			),
		);
	}
	private async block(key: string, n: number) {
		return this.run(
			async (tx) =>
				(
					await sql<{
						bytes: Buffer;
					}>`select bytes from auth.media_blocks where tenant_id=${this.area.tenantId} and scope=${this.area.scope} and object_key=${key} and part=${n}`.execute(
						tx,
					)
				).rows[0]?.bytes,
		);
	}
	async toFile(key: string, path: string) {
		const file = await open(path, 'wx');
		try {
			for (let n = 1; ; n++) {
				const bytes = await this.block(key, n);
				if (!bytes) {
					if (n === 1) throw unavailable();
					break;
				}
				await file.writeFile(bytes);
			}
		} finally {
			await file.close();
		}
	}
	async write(key: string, bytes: Uint8Array) {
		if (bytes.length > 4 * 1024 * 1024) throw unavailable();
		await this.run((tx) => saveBlock(tx, this.area, key, 1, bytes));
	}
	async fromFile(key: string, path: string) {
		await this.write(key, await readFile(path));
	}
	async renditionBytes(key: string) {
		const bytes = await this.block(key, 1);
		if (!bytes) throw unavailable();
		return Uint8Array.from(bytes);
	}
}
