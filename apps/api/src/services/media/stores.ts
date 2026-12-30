import type { Tx } from '@clinks/db/scope';
import type { StorageTarget } from '@clinks/contracts/media-settings';
import { sql } from 'kysely';
import { ApiError } from '../../errors.ts';
import type { Area, Renditions } from '../ports/media-files.ts';
import type { Services } from '../context.ts';

export type MediaBackend = Pick<Services, 'db' | 'mediaStorage' | 'mediaPostgres'>;
export function unavailable() {
	return new ApiError(503, 'error.ws.unavailable');
}
export function bucket(s: Pick<MediaBackend, 'mediaStorage'>) {
	if (!s.mediaStorage) throw unavailable();
	return s.mediaStorage;
}
export async function activeTarget(s: Pick<MediaBackend, 'mediaStorage'>, tx: Tx, area: Area) {
	const result = await sql<{
		storage: StorageTarget;
	}>`select storage from auth.media_targets where tenant_id=${area.tenantId} and scope=${area.scope}`.execute(tx);
	return result.rows[0]?.storage ?? (s.mediaStorage ? 's3' : 'postgres');
}
export function selectStore(s: MediaBackend, area: Area, target: StorageTarget): Renditions {
	if (target === 's3') return bucket(s);
	if (!s.mediaPostgres) throw unavailable();
	return s.mediaPostgres(s.db, area);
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
