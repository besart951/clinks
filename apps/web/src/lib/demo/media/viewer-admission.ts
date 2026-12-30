import { activeRecipient } from './plan-recipient.ts';
import { viewerPrefix, type Invitation, type Profile } from './viewer-invitations.ts';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import type { StoredSession } from '../../session/auth-gateway.ts';
import type { TableReader } from '../../data/database.ts';
import type { PlanSource } from './plan-store.ts';
import { deliveryAddress } from './patient-identity.ts';
import { ApiError, type ErrorCode } from '../../data/api-error.ts';
import type { PublicLanguage } from '../../data/public-language.ts';

const failures = {
	'error.unauthorized': 'unauthorized',
	'error.forbidden': 'forbidden',
	'error.invitation_invalid': 'validation',
	'error.media_viewer.address': 'conflict',
	'error.validation': 'validation',
	'error.ws.invalid_code': 'validation',
	'error.ws.not_found': 'not_found',
} as const satisfies Record<string, ErrorCode>;

export function viewerAdmission(ctx: ViewerContext, lang: PublicLanguage, { records, now }: PlanSource) {
	const base = viewerPrefix(ctx);
	const identity = () => records.read<StoredSession | null>('clinks.workspace.session', null);
	function fail(key: keyof typeof failures): never {
		throw new ApiError(failures[key], lang.t(key), {}, key);
	}
	function settings(db: TableReader) {
		const tenant = db.table('tenants').find((r) => r.id === ctx.tenantId);
		const modes = db.table('mediaSettings').find((r) => r.tenantId === ctx.tenantId && r.scope === ctx.scope)?.settings;
		if (!tenant?.enabledModules.includes(ctx.scope) || !modes) fail('error.ws.not_found');
		return modes;
	}
	function verifyRecipient(db: TableReader, partyId: string, email: string) {
		if (!deliveryAddress(db, ctx.tenantId, partyId, email)) fail('error.media_viewer.address');
	}
	function eligible(db: TableReader, email: string, invitation?: string) {
		const modes = settings(db);
		if (ctx.scope !== 'physio') fail('error.forbidden');
		if (invitation) {
			const entry = records.read<Invitation | null>(base + 'invite:' + invitation, null);
			if (!modes.personalAssignments || !entry || entry.expires <= now() || entry.email !== email)
				fail('error.invitation_invalid');
			verifyRecipient(db, entry.partyId, email);
			return entry.partyId;
		}
		if ((!modes.sales || !modes.publicCatalog) && !records.read<Profile | null>(base + 'profile:' + email, null))
			fail('error.unauthorized');
		return null;
	}
	function team(db: TableReader) {
		const s = identity(),
			modes = settings(db);
		if (
			!s?.verified ||
			s.impersonatorId ||
			s.tenantId !== ctx.tenantId ||
			(!modes.internalLibrary && !modes.personalAssignments)
		)
			fail('error.forbidden');
		if (!activeRecipient(db, s.tenantId, 'spitex', s.userId)) fail('error.forbidden');
		return s.userId;
	}

	function account(db: TableReader) {
		const s = identity();
		if (!s?.verified || s.impersonatorId) fail('error.unauthorized');
		const key =
			ctx.scope === 'spitex'
				? team(db)
				: db
						.table('users')
						.find((u) => u.id === s.userId)
						?.email.toLowerCase();
		if (!key) fail('error.unauthorized');
		return { key, id: s.userId };
	}
	return { settings, verifyRecipient, identity, eligible, team, account, fail };
}
export type ViewerAdmission = ReturnType<typeof viewerAdmission>;
