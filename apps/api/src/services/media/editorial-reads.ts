import { editorialDetails, type EditorialKind, type EditorialRecord } from '@clinks/contracts/media-editorial';
import { type Tx } from '@clinks/db/scope';
import type { MediaScope } from '@clinks/domain/media';
import { sql } from 'kysely';
import { ApiError } from '../../errors.ts';

export const draftTable = (kind: EditorialKind) => (kind === 'video' ? 'mediaEditorialAssets' : 'mediaPlaylists');
export const noEditorialRecord = () => new ApiError(404, 'error.ws.not_found');
export async function readDraft(
	tx: Tx,
	tenantId: string,
	scope: MediaScope,
	kind: EditorialKind,
	id: string,
): Promise<EditorialRecord | null> {
	const row = await tx
		.selectFrom(draftTable(kind))
		.select(['id', 'blocked', 'revision', 'currentVersionId', 'draft'])
		.where('scope', '=', scope)
		.where('tenantId', '=', tenantId)
		.where('id', '=', id)
		.executeTakeFirst();
	return row ? { ...row, kind, draft: editorialDetails.parse(row.draft) } : null;
}
export function editorialSources(tx: Tx, tenantId: string, scope: MediaScope) {
	return tx
		.selectFrom('mediaVersions as v')
		.leftJoin('mediaVersionPublications as p', 'p.id', 'v.id')
		.where('p.id', 'is', null)
		.where('v.tenantId', '=', tenantId)
		.where('v.scope', '=', scope)
		.select(['v.id', 'v.assetId', 'v.scope', 'v.title', 'v.language', 'v.durationSeconds']);
}
export async function readPublishedCaptions(
	tx: Tx,
	tenantId: string,
	scope: MediaScope,
	mediaVersionId: string,
): Promise<string | null> {
	const row = await tx
		.selectFrom('mediaVersionPublications')
		.innerJoin('mediaEditorialAssets', 'mediaEditorialAssets.id', 'mediaVersionPublications.assetId')
		.where('mediaVersionPublications.id', '=', mediaVersionId)
		.where('mediaVersionPublications.tenantId', '=', tenantId)
		.where('mediaVersionPublications.scope', '=', scope)
		.where('mediaEditorialAssets.blocked', '=', false)
		.select(sql<string>`details ->> 'captions'`.as('captions'))
		.executeTakeFirst();
	return row?.captions || null;
}
