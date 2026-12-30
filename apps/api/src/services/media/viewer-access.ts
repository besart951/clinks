import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { inScope } from '@clinks/db/scope';
import { hashSecret } from '../../crypto.ts';
import { forbidden, unauthorized } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Services } from '../context.ts';
import {
	openViewer,
	physioViewer,
	portalSummary,
	resolveMediaViewer,
	teamViewer,
	viewerCookieSeconds,
	viewerModes,
	viewerScope,
} from './viewer-identity.ts';
import { claimInvitation, viewerAdmission } from './viewer-tickets.ts';
export function viewerAccess(services: Pick<Services, 'db' | 'now'>) {
	const now = services.now;
	return {
		cookieSeconds: viewerCookieSeconds,
		portal(ctx: ViewerContext, token: string | undefined) {
			return inScope(services.db, viewerScope(ctx), async (tx) =>
				portalSummary(tx, await resolveMediaViewer(tx, ctx, token, now())),
			);
		},
		signOut(ctx: ViewerContext, token: string) {
			return inScope(services.db, viewerScope(ctx), (tx) =>
				tx
					.deleteFrom('auth.mediaViewerSessions')
					.where('tenantId', '=', ctx.tenantId)
					.where('scope', '=', ctx.scope)
					.where('digest', '=', hashSecret(token))
					.execute(),
			);
		},
		async account(claims: AccessClaims, context: ViewerContext, invitation?: string) {
			return inScope(services.db, viewerScope(context), async (tx) => {
				if (context.scope === 'spitex') {
					const m = await viewerModes(tx, context);
					if (!m.internalLibrary && !m.personalAssignments) throw forbidden();
					return openViewer(tx, services, context, await teamViewer(tx, context, claims, now()), claims);
				}
				const u = await tx
					.selectFrom('users')
					.select('email')
					.where('id', '=', claims.sub)
					.where('emailVerifiedAt', 'is not', null)
					.executeTakeFirst();
				if (!u) throw unauthorized();

				const email = u.email.toLowerCase();
				const ticket = await viewerAdmission(tx, context, email, now, invitation ? { token: invitation } : undefined);
				const viewer = await physioViewer(tx, context, email, ticket?.partyId ?? null, now());
				if (ticket) await claimInvitation(tx, ticket, now());
				return openViewer(tx, services, context, viewer, claims);
			});
		},
	};
}
