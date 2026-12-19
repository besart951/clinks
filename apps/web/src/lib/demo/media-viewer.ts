import { mockPersonalPortal, mockPlanPosition } from './media-plans.ts';
import { newId } from '@clinks/domain/ids';
import { roleGrants } from '@clinks/domain/permissions';
import { emptyLibrarySettings } from '@clinks/contracts/media-settings';
import type { ViewerContext, ViewerSummary } from '@clinks/contracts/media-viewer';
import type { StoredSession } from '../session/auth-gateway.ts';
import { browserStorage, StoragePreferences } from '../platform/web-storage.ts';
import { WorkspaceCache, emptySnapshot } from '../data/database.ts';
import { ApiError } from '../data/api-error.ts';
import { roleFor } from '../data/account.ts';
import type { PublicLanguage } from '../data/public-booking.ts';
import type { MediaViewerRepository } from '../data/media-viewer.ts';

type Invitation = { partyId: string; email: string; expires: number };
type Profile = { viewerId: string; partyId: string | null };
type DemoSession = { summary: ViewerSummary; key: string; account: string | null; expires: number };
const prefix = (ctx: ViewerContext) => 'clinks.demo.media-viewer.' + ctx.tenantId + '.' + ctx.scope + '.';
export const mockProfile = (ctx: ViewerContext, key: string) =>
	new StoragePreferences(browserStorage()).read<Profile | null>(prefix(ctx) + 'profile:' + key, null);
/** The staff repository calls this after authorizing the current patient, as it does in the API. */
export function issueMockViewerInvitation(ctx: ViewerContext, partyId: string, email: string) {
	const prefs = new StoragePreferences(browserStorage()),
		base = prefix(ctx),
		token = newId<string>();
	const old = prefs.read<string | null>(base + 'patient:' + partyId, null);
	if (old) prefs.remove(base + 'invite:' + old);
	prefs.write(base + 'invite:' + token, {
		partyId,
		email: email.toLowerCase().trim(),
		expires: Date.now() + 24 * 3600000,
	} satisfies Invitation);
	prefs.write(base + 'patient:' + partyId, token);
	return token;
}
export function mockMediaViewer(ctx: ViewerContext, lang: PublicLanguage): MediaViewerRepository {
	const storage = browserStorage(),
		prefs = new StoragePreferences(storage),
		base = prefix(ctx);
	let challenge: { id: string; email: string; invitation?: string; expires: number; tries: number } | undefined;
	const data = () => new WorkspaceCache({ storage, seed: emptySnapshot, localize: lang.t });
	const identity = () => prefs.read<StoredSession | null>('clinks.workspace.session', null);
	function fail(key: string): never {
		const code = key === 'error.unauthorized' ? 'unauthorized' : key === 'error.forbidden' ? 'forbidden' : 'validation';
		throw new ApiError(code, lang.t(key), {}, key);
	}
	function settings(db: WorkspaceCache) {
		return (
			db.table('mediaSettings').find((r) => r.tenantId === ctx.tenantId && r.scope === ctx.scope)?.settings ??
			emptyLibrarySettings()
		);
	}
	function showOrders(db: WorkspaceCache) {
		const { publicCatalog, sales } = settings(db);
		return publicCatalog && sales;
	}
	function verifyRecipient(db: WorkspaceCache, partyId: string, email: string) {
		const ids = new Set(
			db
				.table('partyContactPoints')
				.filter((p) => p.tenantId === ctx.tenantId && p.channel === 'email' && p.value.trim().toLowerCase() === email)
				.map((p) => p.partyId),
		);
		const matches = db.table('parties').filter((p) => p.tenantId === ctx.tenantId && !p.archived && ids.has(p.id));
		if (
			matches.length !== 1 ||
			matches[0].id !== partyId ||
			!db.table('partyRoles').some((r) => r.partyId === partyId && r.role === 'patient')
		)
			fail('error.media_viewer.address');
	}
	function eligible(db: WorkspaceCache, email: string, invitation?: string) {
		const modes = settings(db);
		if (ctx.scope !== 'physio') fail('error.forbidden');
		if (invitation) {
			const entry = prefs.read<Invitation | null>(base + 'invite:' + invitation, null);
			if (!modes.personalAssignments || !entry || entry.expires <= Date.now() || entry.email !== email)
				fail('error.invitation_invalid');
			verifyRecipient(db, entry.partyId, email);
			return entry.partyId;
		}
		if ((!modes.sales || !modes.publicCatalog) && !prefs.read<Profile | null>(base + 'profile:' + email, null))
			fail('error.unauthorized');
		return null;
	}
	function team(db: WorkspaceCache) {
		const s = identity(),
			modes = settings(db);
		if (
			!s?.verified ||
			s.impersonatorId ||
			s.tenantId !== ctx.tenantId ||
			(!modes.internalLibrary && !modes.personalAssignments)
		)
			fail('error.forbidden');
		const role = roleFor(db, s.userId, s.tenantId);
		if (!(roleGrants(role, 'spitex.read') || roleGrants(role, 'spitex.own.read'))) fail('error.forbidden');
		return s.userId;
	}
	function open(db: WorkspaceCache, key: string, account: string | null, invitation?: string) {
		const partyId = ctx.scope === 'physio' ? eligible(db, key, invitation) : null;
		const profile = prefs.read<Profile>(base + 'profile:' + key, { viewerId: newId(), partyId: null });
		if (partyId && profile.partyId && profile.partyId !== partyId) fail('error.media_viewer.address');
		profile.partyId ??= partyId;
		if (profile.partyId) verifyRecipient(db, profile.partyId, key);
		if (invitation) prefs.remove(base + 'invite:' + invitation);
		prefs.write(base + 'profile:' + key, profile);
		const summary = {
			...ctx,
			viewerId: profile.viewerId,
			showOrders: showOrders(db),
			linkedPatient: !!profile.partyId && settings(db).personalAssignments,
		};
		prefs.write(base + 'session', { summary, account, key, expires: Date.now() + 8 * 3600000 } satisfies DemoSession);
		return summary;
	}
	async function recipient() {
		const saved = prefs.read<DemoSession | null>(base + 'session', null);
		if (!saved || saved.expires <= Date.now() || (saved.account && identity()?.userId !== saved.account))
			fail('error.unauthorized');
		const db = data();
		if (ctx.scope === 'spitex') return team(db);
		const profile = mockProfile(ctx, saved.key);
		if (!profile?.partyId || !settings(db).personalAssignments) return null;
		verifyRecipient(db, profile.partyId, saved.key);
		return profile.partyId;
	}
	return {
		async plans() {
			const id = await recipient();
			return id ? mockPersonalPortal(data(), ctx, id) : [];
		},
		async position(id, p) {
			const person = await recipient();
			if (!person) fail('error.forbidden');
			if (!mockPlanPosition(data(), ctx, person, id, p)) fail('error.validation');
		},
		async current() {
			const saved = prefs.read<DemoSession | null>(base + 'session', null);
			if (!saved || saved.expires <= Date.now() || (saved.account && identity()?.userId !== saved.account)) return null;
			const db = data();
			if (ctx.scope === 'spitex') team(db);
			const profile = prefs.read<Profile | null>(base + 'profile:' + saved.key, null);
			const linkedPatient = !!profile?.partyId && settings(db).personalAssignments;
			if (profile?.partyId && linkedPatient) verifyRecipient(db, profile.partyId, saved.key);
			return { ...saved.summary, linkedPatient, showOrders: showOrders(db) };
		},
		async code(raw, invitation) {
			const id = newId(),
				email = raw.trim().toLowerCase();
			try {
				eligible(data(), email, invitation);
				challenge = { id, email, invitation, tries: 0, expires: Date.now() + 600000 };
			} catch {
				challenge = undefined;
			}
			return { id };
		},
		async confirm(id, code) {
			if (
				!challenge ||
				challenge.id !== id ||
				challenge.expires <= Date.now() ||
				++challenge.tries > 5 ||
				code !== '000000'
			)
				fail('error.ws.invalid_code');
			const { email, invitation } = challenge;
			challenge = undefined;
			return open(data(), email, null, invitation);
		},
		async account(invitation) {
			const s = identity(),
				db = data();
			if (!s?.verified || s.impersonatorId) fail('error.unauthorized');
			const key =
				ctx.scope === 'spitex'
					? team(db)
					: db
							.table('users')
							.find((u) => u.id === s.userId)
							?.email.toLowerCase();
			if (!key) fail('error.unauthorized');
			return open(db, key, s.userId, invitation);
		},
		async logout() {
			prefs.remove(base + 'session');
		},
	};
}
