import { sql } from 'kysely';
import { z } from 'zod';
import { asTenantSystem, type Tx } from '@clinks/db/scope';
import { mediaPermission } from '@clinks/domain/media';
import { mediaGrantCommand, type MediaGrantCommand } from '@clinks/contracts/media-grants';
import { ApiError, forbidden } from '../errors.ts';
import { requirePermission } from './permissions.ts';
import type { MediaContext } from './media-access.ts';

export interface GrantActor extends MediaContext {
	actorId: string | null;
}

/** Convert a user-visible inclusive end date to the exact start of the following local day.
 * Window boundaries use the tenant's configured timezone, including DST crossings.
 */
export async function mediaGrantEndForDate(tx: Tx, tenantId: string, through: string): Promise<Date> {
	if (!z.iso.date().safeParse(through).success) throw new ApiError(400, 'error.validation');
	const row = await tx
		.selectFrom('tenants')
		.select(sql<Date>`(${through}::date+1)::timestamp AT TIME ZONE time_zone`.as('end'))
		.where('id', '=', tenantId)
		.executeTakeFirst();
	if (!row) throw forbidden();
	return row.end;
}

type Issue = Extract<MediaGrantCommand, { action: 'issue' }>;
async function ensureAssignable(tx: Tx, ctx: MediaContext, input: Issue) {
	const { tenantId, scope } = ctx;
	// Reconciliation can settle an accepted purchase after new sales close or an exercise is withdrawn.
	// Its immutable payment and offer must cover this exact person, target and period. Playback still checks withdrawal.
	if (input.source === 'paid') {
		const target = input.target.kind === 'video' ? sql.ref('i.media_version_id') : sql.ref('i.playlist_version_id');
		const settlement = await sql`SELECT FROM auth.media_settlements s JOIN auth.media_orders o ON o.id=s.order_id
 JOIN media_offer_items i ON i.offer_version_id=o.offer_version_id WHERE s.id=${input.sourceId} AND s.tenant_id=${tenantId}
 AND s.scope=${scope} AND NOT s.refunded AND o.viewer_id=${input.viewerId} AND ${target}=${input.target.id}
 AND s.starts_at=${input.startsAt} AND s.ends_at=${input.endsAt}`.execute(tx);
		if (settlement.rows.length) return;
	}
	const eligible = input.source === 'personal' ? sql.ref('p.personal_eligible') : sql.ref('p.package_eligible');
	const enabled = input.source === 'personal' ? sql.ref('settings.personal_assignments') : sql.ref('settings.sales');
	const published =
		input.target.kind === 'video'
			? sql`
   FROM media_version_publications p JOIN media_versions v ON (v.tenant_id,v.scope,v.id)=(p.tenant_id,p.scope,p.id)
   JOIN media_editorial_assets a ON (a.tenant_id,a.scope,a.id)=(v.tenant_id,v.scope,v.asset_id)`
			: sql`
   FROM media_playlist_versions p JOIN media_playlists a ON (a.tenant_id,a.scope,a.id)=(p.tenant_id,p.scope,p.playlist_id)`;
	const result = await sql`SELECT 1 ${published} JOIN media_library_settings settings
 ON (settings.tenant_id,settings.scope)=(p.tenant_id,p.scope)
 WHERE (p.tenant_id,p.scope,p.id)=(${tenantId}::uuid,${scope},${input.target.id}::uuid) AND ${enabled} AND ${eligible} AND NOT a.blocked`.execute(
		tx,
	);
	if (!result.rows.length) throw new ApiError(409, 'error.conflict');
}

/** Assignments validate the treatment/team relationship before calling. Paid changes are system-only.
 * operationId identifies an exact command, grantId identifies the independent entitlement through its lifetime.
 */
export async function changeMediaGrant(tx: Tx, actor: GrantActor, input: MediaGrantCommand, now: Date) {
	const parsed = mediaGrantCommand.safeParse(input);
	if (!parsed.success) throw new ApiError(400, 'error.validation');
	const command = parsed.data;
	const { tenantId, scope, actorId } = actor;
	if (actorId) await requirePermission(tx, tenantId, actorId, mediaPermission(scope, 'assign'));
	return asTenantSystem(tx, { tenantId, userId: actorId }, async () => {
		const query = () =>
			tx
				.selectFrom('auth.mediaGrants')
				.selectAll()
				.where('id', '=', command.grantId)
				.where('tenantId', '=', tenantId)
				.where('scope', '=', scope);
		const fresh = await tx
			.insertInto('auth.mediaGrantOperations')
			.values({
				id: command.operationId,
				tenantId,
				scope,
				actorId,
				grantId: command.grantId,
				command: JSON.stringify(command),
			})
			.onConflict((c) => c.column('id').doNothing())
			.returning('id')
			.executeTakeFirst();
		if (!fresh) {
			const original = await tx
				.selectFrom('auth.mediaGrantOperations')
				.select('id')
				.where('id', '=', command.operationId)
				.where('tenantId', '=', tenantId)
				.where('scope', '=', scope)
				.where((eb) => (actorId ? eb('actorId', '=', actorId) : eb('actorId', 'is', null)))
				.where(sql<boolean>`command = ${JSON.stringify(command)}::jsonb`)
				.executeTakeFirst();
			if (!original) throw new ApiError(409, 'error.conflict');
			return query().executeTakeFirstOrThrow();
		}
		if (command.action === 'issue') {
			if (command.source === 'paid' && actorId) throw forbidden();
			if (Date.parse(command.endsAt) <= Date.parse(command.startsAt)) throw new ApiError(400, 'error.validation');
			await ensureAssignable(tx, actor, command);
			const inserted = await tx
				.insertInto('auth.mediaGrants')
				.values({
					id: command.grantId,
					tenantId,
					scope,
					viewerId: command.viewerId,
					source: command.source,
					sourceId: command.sourceId,
					playlistVersionId: command.target.kind === 'playlist' ? command.target.id : null,
					mediaVersionId: command.target.kind === 'video' ? command.target.id : null,
					startsAt: command.startsAt,
					endsAt: command.endsAt,
					revokedAt: null,
				})
				.onConflict((c) => c.doNothing())
				.returningAll()
				.executeTakeFirst();
			if (!inserted) throw new ApiError(409, 'error.conflict');
			return inserted;
		}
		const current = await query().forUpdate().executeTakeFirst();
		if (!current) throw new ApiError(404, 'error.ws.not_found');
		if (current.source === 'paid' && actorId) throw forbidden();
		if (
			current.revision !== command.revision ||
			current.revokedAt ||
			(command.action === 'extend' && Date.parse(command.endsAt) <= +current.endsAt)
		)
			throw new ApiError(409, 'error.conflict');
		return tx
			.updateTable('auth.mediaGrants')
			.set({
				...(command.action === 'extend' ? { endsAt: command.endsAt } : { revokedAt: now }),
				revision: current.revision + 1,
				updatedAt: now,
			})
			.where('id', '=', current.id)
			.where('tenantId', '=', tenantId)
			.where('scope', '=', scope)
			.returningAll()
			.executeTakeFirstOrThrow();
	});
}
