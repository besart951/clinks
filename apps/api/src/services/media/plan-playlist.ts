import type { ChangePlan } from '@clinks/contracts/media-assignments';
import { type Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { uuid } from '../../crypto.ts';
import { forbidden } from '../../errors.ts';
import { changeMediaGrant, type GrantActor } from './grants.ts';
import { readLibrarySettings } from './settings.ts';
import { conflict } from './plan-operation.ts';

export async function replacePlaylist(
	tx: Tx,
	a: GrantActor,
	viewerId: string,
	planId: string,
	input: Extract<ChangePlan, { action: 'updatePlaylist' }>,
	now: Date,
) {
	if (a.scope !== 'physio' || !(await readLibrarySettings(tx, a.tenantId, a.scope)).personalAssignments)
		throw forbidden();
	const {
		rows: [item],
	} = await sql<{ id: string; grantId: string; revision: number; startsAt: Date; endsAt: Date }>`
 SELECT i.id,g.id grant_id,g.revision,g.starts_at,g.ends_at
 FROM auth.media_plan_items i JOIN auth.media_plans p ON p.id=i.plan_id
 JOIN auth.media_grants g ON g.id=i.grant_id
 JOIN media_playlist_versions old ON old.id=g.playlist_version_id
 JOIN media_playlists l ON l.id=old.playlist_id
 JOIN media_playlist_versions current ON current.id=l.current_version_id
 WHERE p.tenant_id=${a.tenantId} AND p.scope=${a.scope} AND p.id=${planId} AND p.viewer_id=${viewerId}
 AND p.revision=${input.revision} AND NOT p.revoked AND g.source='personal' AND g.source_id=p.id
 AND g.viewer_id=p.viewer_id AND g.revoked_at IS NULL AND g.ends_at>${now} AND g.playlist_version_id=${input.previous}
 AND NOT l.blocked AND current.id=${input.next} AND current.personal_eligible AND current.id<>old.id
 AND NOT EXISTS(SELECT FROM auth.media_plan_items other JOIN auth.media_grants x ON x.id=other.grant_id WHERE other.plan_id=p.id AND x.playlist_version_id=current.id)
 FOR UPDATE OF p,i,g,l`.execute(tx);
	if (!item) throw conflict();
	const actor = { ...a, actorId: null };
	const grantId = uuid();
	await changeMediaGrant(
		tx,
		actor,
		{
			action: 'issue',
			operationId: uuid(),
			grantId,
			source: 'personal',
			sourceId: planId,
			viewerId,
			target: { kind: 'playlist', id: input.next },
			startsAt: item.startsAt.toISOString(),
			endsAt: item.endsAt.toISOString(),
		},
		now,
	);
	await changeMediaGrant(
		tx,
		actor,
		{ action: 'revoke', operationId: uuid(), grantId: item.grantId, revision: item.revision },
		now,
	);
	await sql`UPDATE auth.media_plan_items SET grant_id=${grantId} WHERE id=${item.id} AND plan_id=${planId}`.execute(tx);
	// A running workout owns its own stable positions. A legacy numeric index is ambiguous after reordering.
	await sql`UPDATE auth.media_plans SET revision=revision+1,position_index=NULL,position_seconds=NULL WHERE id=${planId} AND viewer_id=${viewerId}`.execute(
		tx,
	);
}
