import type { Tx } from '@clinks/db/scope';
import type { Database } from '@clinks/db/schema';
import type { Selectable } from 'kysely';
import type { MediaScope } from '@clinks/domain/media';
import type { MediaUploadView } from '@clinks/contracts/media-uploads';
import { ApiError } from '../../errors.ts';

export const maxEncodingAttempts = 3;
export type Upload = Selectable<Database['auth.mediaUploads']>;
export const uploadNotFound = () => new ApiError(404, 'error.ws.not_found');
export const uploadConflict = () => new ApiError(409, 'error.conflict');
export function sourceKey(row: Pick<Upload, 'tenantId' | 'scope' | 'id'>) {
	return `originals/${row.tenantId}/${row.scope}/${row.id}`;
}
export function selectJob(tx: Tx, tenantId: string, scope: MediaScope, id: string) {
	return tx
		.selectFrom('auth.mediaUploads')
		.selectAll()
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.where('id', '=', id);
}
export function uploadView(
	row: Upload,
	now: Date,
	receivedParts: MediaUploadView['receivedParts'] = [],
): MediaUploadView {
	return {
		id: row.id,
		assetId: row.assetId,
		status: row.status === 'uploading' && row.expiresAt <= now ? 'expired' : row.status,
		sizeBytes: row.sizeBytes,
		failure: row.failure,
		receivedParts,
	};
}
