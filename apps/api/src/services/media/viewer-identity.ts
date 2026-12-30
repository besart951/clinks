import { viewerLimits } from '@clinks/domain/media-access';
import { sql } from 'kysely';
import type { Tx } from '@clinks/db/scope';
import type { ViewerContext, ViewerPortal, ViewerSummary } from '@clinks/contracts/media-viewer';
import { roleGrants } from '@clinks/domain/permissions';
import { ApiError, forbidden, unauthorized } from '../../errors.ts';
import { hashSecret, randomToken } from '../../crypto.ts';
import type { Services } from '../context.ts';
import type { AccessClaims } from '../../tokens.ts';
import { activeRole } from '../permissions.ts';

export const viewerScope = (context: ViewerContext) => ({ tenantId: context.tenantId, userId: null });
export const viewerCookieSeconds = viewerLimits.sessionSeconds;
export const missingViewer = () => new ApiError(404, 'error.ws.not_found');

export async function viewerModes(tx: Tx, context: ViewerContext) {
	const row = await tx
		.selectFrom('mediaLibrarySettings as setting')
		.innerJoin('tenants as tenant', 'tenant.id', 'setting.tenantId')
		.select([
			'tenant.enabledModules',
			'setting.personalAssignments',
			'setting.internalLibrary',
			'setting.sales',
			'setting.publicCatalog',
		])
		.where('setting.tenantId', '=', context.tenantId)
		.where('setting.scope', '=', context.scope)
		.executeTakeFirst();
	if (!row?.enabledModules.includes(context.scope)) throw missingViewer();
	return row;
}

/** Only an explicitly chosen patient with an unambiguous delivery address may accept a clinical invitation. */
export async function verifyRecipient(tx: Tx, partyId: string, email: string) {
	const matches = await tx
		.selectFrom('party_contact_points as point')
		.innerJoin('parties as p', 'p.id', 'point.partyId')
		.select('p.id')
		.distinct()
		.where('point.channel', '=', 'email')
		.where(sql<boolean>`lower(trim(point.value))=${email}`)
		.where('p.archived', '=', false)
		.limit(2)
		.execute();
	const patient = await tx
		.selectFrom('party_roles')
		.select('id')
		.where('partyId', '=', partyId)
		.where('role', '=', 'patient')
		.executeTakeFirst();
	if (!patient || matches.length !== 1 || matches[0].id !== partyId)
		throw new ApiError(409, 'error.media_viewer.address');
}

export async function verifyTeam(tx: Tx, tenantId: string, userId: string) {
	const m = await tx
		.selectFrom('memberships')
		.select('platformAccess')
		.where('tenantId', '=', tenantId)
		.where('userId', '=', userId)
		.where('status', '=', 'active')
		.executeTakeFirst();
	const role = await activeRole(tx, tenantId, userId);
	if (!m || m.platformAccess || !(roleGrants(role, 'spitex.read') || roleGrants(role, 'spitex.own.read')))
		throw forbidden();
}

export async function teamViewer(tx: Tx, context: ViewerContext, claims: AccessClaims, now: Date) {
	if (claims.tenant_id !== context.tenantId || context.scope !== 'spitex') throw forbidden();
	await verifyTeam(tx, context.tenantId, claims.sub);
	const keys = { ...context, userId: claims.sub };
	return tx
		.insertInto('auth.mediaViewers')
		.values({ ...keys, partyId: null, email: null, verifiedAt: now })
		.onConflict((c) => c.columns(['tenantId', 'scope', 'userId']).doUpdateSet({ userId: claims.sub }))
		.returning(['id', 'partyId'])
		.executeTakeFirstOrThrow();
}

export async function physioViewer(tx: Tx, context: ViewerContext, email: string, partyId: string | null, now: Date) {
	const v = await tx
		.insertInto('auth.mediaViewers')
		.values({ ...context, email, userId: null, partyId: null, verifiedAt: now })
		.onConflict((c) => c.columns(['tenantId', 'scope', 'email']).doUpdateSet({ verifiedAt: now }))
		.returning(['id', 'partyId'])
		.executeTakeFirstOrThrow();
	if (partyId && v.partyId && v.partyId !== partyId) throw new ApiError(409, 'error.media_viewer.address');
	if (partyId || v.partyId) await verifyRecipient(tx, partyId ?? v.partyId!, email);
	if (partyId && !v.partyId) {
		await tx.deleteFrom('auth.mediaViewerSessions').where('viewerId', '=', v.id).execute();
		await tx
			.updateTable('auth.mediaViewers')
			.set({ partyId, updatedAt: now, revision: sql`revision+1` })
			.where('id', '=', v.id)
			.execute();
	}
	return { ...v, partyId: partyId ?? v.partyId };
}

/** This UI-only lookup is omitted on the per-segment playback authorization path. */
export async function portalSummary(tx: Tx, viewer: ViewerSummary): Promise<ViewerPortal> {
	const { rows } = await sql<{ showOrders: boolean }>`
        SELECT EXISTS (
            SELECT FROM media_library_settings
            WHERE tenant_id=${viewer.tenantId} AND scope=${viewer.scope} AND public_catalog AND sales
        ) OR EXISTS (
            SELECT FROM auth.media_orders
            WHERE tenant_id=${viewer.tenantId} AND scope=${viewer.scope} AND viewer_id=${viewer.viewerId}
        ) AS "showOrders"
    `.execute(tx);
	return { ...viewer, showOrders: rows[0]!.showOrders };
}

export async function openViewer(
	tx: Tx,
	services: Pick<Services, 'now'>,
	context: ViewerContext,
	viewer: { id: string; partyId: string | null },
	claims?: AccessClaims,
) {
	const token = randomToken();
	await tx.deleteFrom('auth.mediaViewerSessions').where('expiresAt', '<=', services.now()).execute();
	await tx
		.insertInto('auth.mediaViewerSessions')
		.values({
			...context,
			viewerId: viewer.id,
			digest: hashSecret(token),
			expiresAt: new Date(services.now().getTime() + viewerCookieSeconds * 1000),
			accountFamilyId: claims?.sid ?? null,
			accountUserId: claims?.sub ?? null,
		})
		.execute();
	return {
		token,
		summary: await portalSummary(tx, { ...context, viewerId: viewer.id, linkedPatient: !!viewer.partyId }),
	};
}

/** Used for every patient-facing API call, including playback. Call within an explicitly tenant-scoped system transaction. */
export async function resolveMediaViewer(
	tx: Tx,
	context: ViewerContext,
	token: string | undefined,
	now: Date,
): Promise<ViewerSummary> {
	if (!token) throw unauthorized();
	const session = await tx
		.selectFrom('auth.mediaViewerSessions as s')
		.innerJoin('auth.mediaViewers as v', 'v.id', 's.viewerId')
		.select(['s.expiresAt', 's.accountFamilyId', 's.accountUserId', 'v.id', 'v.partyId', 'v.userId', 'v.email'])
		.where('s.tenantId', '=', context.tenantId)
		.where('s.scope', '=', context.scope)
		.where('s.digest', '=', hashSecret(token))
		.where('s.expiresAt', '>', now)
		.executeTakeFirst();
	if (!session) throw unauthorized();
	const modes = await viewerModes(tx, context);
	if (session.accountFamilyId && session.accountUserId) {
		const active = await tx
			.selectFrom('auth.refreshTokens')
			.select('id')
			.where('familyId', '=', session.accountFamilyId)
			.where('userId', '=', session.accountUserId)
			.where('revokedAt', 'is', null)
			.where('replacedAt', 'is', null)
			.where('expiresAt', '>', now)
			.executeTakeFirst();
		if (!active) throw unauthorized();
	}
	if (context.scope === 'spitex') {
		if (!session.userId || (!modes.internalLibrary && !modes.personalAssignments)) throw forbidden();
		await verifyTeam(tx, context.tenantId, session.userId);
	}
	if (modes.personalAssignments && session.partyId && session.email)
		await verifyRecipient(tx, session.partyId, session.email);
	// Existing account access also serves paid periods after stopping new sales. Content permissions are checked independently.
	return { ...context, viewerId: session.id, linkedPatient: !!session.partyId && modes.personalAssignments };
}
