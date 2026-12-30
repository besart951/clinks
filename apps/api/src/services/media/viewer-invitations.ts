import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { asTenantSystem, type Tx } from '@clinks/db/scope';
import { mediaPermission } from '@clinks/domain/media';
import { viewerLimits } from '@clinks/domain/media-access';
import { sql } from 'kysely';
import { hashSecret, randomToken } from '../../crypto.ts';
import { forbidden } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services } from '../context.ts';
import { requirePermission, withPermission } from '../permissions.ts';
import { verifyRecipient, viewerModes } from './viewer-identity.ts';

type Notify = (tx: Tx, context: ViewerContext, email: string, invitation: string) => Promise<void>;
export function patientInvitations(services: Pick<Services, 'db' | 'now'>, notify: Notify) {
	return async function invite(claims: AccessClaims, input: { partyId: string; email: string }, caller: Caller) {
		return withPermission(services.db, claims, mediaPermission('physio', 'assign'), async (tx, member) => {
			const context = { tenantId: member.tenantId, scope: 'physio' } as const;
			// Verify the operator's actual access to this patient before switching to the private ticket tables.
			await requirePermission(tx, member.tenantId, member.userId, 'physio.read');
			const visible = await tx
				.selectFrom('party_roles')
				.select('id')
				.where('partyId', '=', input.partyId)
				.where('role', '=', 'patient')
				.executeTakeFirst();
			if (!visible) throw forbidden();
			return asTenantSystem(tx, member, async (tx) => {
				if (!(await viewerModes(tx, context)).personalAssignments) throw forbidden();
				await sql`select pg_advisory_xact_lock(hashtextextended(${'viewer-invite:' + input.partyId},0))`.execute(tx);
				await verifyRecipient(tx, input.partyId, input.email);
				const token = randomToken(),
					current = services.now();
				await tx
					.updateTable('auth.mediaViewerTickets')
					.set({ usedAt: current })
					.where('tenantId', '=', context.tenantId)
					.where('scope', '=', context.scope)
					.where('partyId', '=', input.partyId)
					.where('purpose', '=', 'invite')
					.where('usedAt', 'is', null)
					.execute();
				await tx
					.insertInto('auth.mediaViewerTickets')
					.values({
						...context,
						email: input.email,
						partyId: input.partyId,
						purpose: 'invite',
						parentId: null,
						digest: hashSecret(token),
						usedAt: null,
						expiresAt: new Date(current.getTime() + viewerLimits.invitationMilliseconds),
					})
					.execute();
				await notify(tx, context, input.email, token);
				await audit(
					tx,
					{
						action: 'media.viewer.invited',
						tenantId: member.tenantId,
						actorId: member.userId,
						target: input.partyId,
					},
					caller,
				);
			});
		});
	};
}
