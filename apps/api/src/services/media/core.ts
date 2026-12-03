import type { Db } from '@clinks/db/client';
import { mediaPermission, type MediaScope } from '@clinks/domain/media';
import type { AccessClaims } from '../../tokens.ts';
import { ApiError } from '../../errors.ts';
import { withPermission } from '../permissions.ts';

export async function editorialVersion(db: Db, claims: AccessClaims, scope: MediaScope, assetId: string, id: string) {
	const version = await withPermission(db, claims, mediaPermission(scope, 'edit'), (tx, actor) =>
		tx
			.selectFrom('mediaVersions')
			.select(['id', 'assetId', 'scope', 'title', 'language', 'durationSeconds'])
			.where('tenantId', '=', actor.tenantId)
			.where('scope', '=', scope)
			.where('assetId', '=', assetId)
			.where('id', '=', id)
			.executeTakeFirst(),
	);
	if (!version) throw new ApiError(404, 'error.ws.not_found');
	return version;
}
