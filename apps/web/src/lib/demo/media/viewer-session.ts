import type { ViewerContext, ViewerPortal, ViewerSummary } from '@clinks/contracts/media-viewer';
import { newId } from '@clinks/domain/ids';
import { viewerLimits } from '@clinks/domain/media-access';
import type { TableReader } from '../../data/database.ts';
import type { PlanSource } from './plan-store.ts';
import { type ViewerAdmission } from './viewer-admission.ts';
import { mockProfile, viewerPrefix, type Profile } from './viewer-invitations.ts';

type DemoSession = { summary: ViewerSummary; key: string; account: string | null; expires: number };

/** Profiles are permanent. Each short-lived session remains bound to its original viewer. */
export function viewerSession(ctx: ViewerContext, { records, now }: PlanSource, access: ViewerAdmission) {
	const base = viewerPrefix(ctx);
	const sessionKey = base + 'session';
	function summary(db: TableReader, profile: Profile): ViewerPortal {
		const modes = access.settings(db);
		return {
			...ctx,
			viewerId: profile.viewerId,
			showOrders: modes.sales && modes.publicCatalog,
			linkedPatient: !!profile.partyId && modes.personalAssignments,
		};
	}
	function open(db: TableReader, key: string, account: string | null, invitation?: string) {
		const partyId = ctx.scope === 'physio' ? access.eligible(db, key, invitation) : null;
		const profile = mockProfile(records, ctx, key) ?? { viewerId: newId<string>(), partyId: null };
		if (partyId && profile.partyId && profile.partyId !== partyId) return access.fail('error.media_viewer.address');
		profile.partyId ??= partyId;
		if (profile.partyId) access.verifyRecipient(db, profile.partyId, key);
		const portal = summary(db, profile);
		const session: DemoSession = { summary: portal, account, key, expires: now() + viewerLimits.sessionSeconds * 1000 };
		const changes: [string, object | null][] = [
			[base + 'profile:' + key, profile],
			[sessionKey, session],
		];
		if (invitation && partyId) changes.push([base + 'invite:' + invitation, null]);
		records.commit(...changes);
		return portal;
	}
	function current(db: TableReader) {
		const saved = records.read<DemoSession | null>(sessionKey, null);
		if (
			!saved ||
			saved.expires <= now() ||
			saved.summary.scope !== ctx.scope ||
			saved.summary.tenantId !== ctx.tenantId
		)
			return null;
		if (saved.account) {
			const user = access.identity();
			if (!user?.verified || user.impersonatorId || user.userId !== saved.account) return null;
		}
		const profile = mockProfile(records, ctx, saved.key);
		if (!profile || profile.viewerId !== saved.summary.viewerId) return null;
		const portal = summary(db, profile);
		if (ctx.scope === 'spitex') {
			const id = access.team(db);
			return id === saved.account && id === saved.key ? { portal, recipient: id } : null;
		}
		const recipient = portal.linkedPatient ? profile.partyId : null;
		if (recipient) access.verifyRecipient(db, recipient, saved.key);
		return { portal, recipient };
	}
	function recipient(db: TableReader) {
		const session = current(db);
		if (!session) return access.fail('error.unauthorized');
		return session.recipient;
	}
	return { open, current, recipient, logout: () => records.commit([sessionKey, null]) };
}
