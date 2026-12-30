import type { InvitationRow } from '@clinks/db/schema';
import { enforceRateLimit } from '../../rate-limit.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services } from '../context.ts';
import { withPermission } from '../permissions.ts';
import { withSettingsAccess } from './access.ts';
import { type InvitationDelivery, issueInvitation } from './invitation-delivery.ts';
import { changeInvitation, createPending, invitationRole, pendingInvitation } from './invitation-writes.ts';

type SendInvitation = (delivery: InvitationDelivery, locale: Caller['locale']) => Promise<void>;

/** Prepare the link and its audit in one transaction. Mail is sent after commit. */
export function teamInvitations({ db, limiter, now }: Pick<Services, 'db' | 'limiter' | 'now'>, send: SendInvitation) {
	const limitActor = (id: string) => enforceRateLimit(limiter, `invite:user:${id}`, 20);
	return {
		async invitations(claims: AccessClaims) {
			return withPermission(db, claims, 'team.manage', async (tx, { tenantId }) => {
				const rows = await tx
					.selectFrom('invitations')
					.selectAll()
					.where('tenantId', '=', tenantId)
					.orderBy('createdAt', 'desc')
					.execute();
				return rows.map(invitationDto);
			});
		},
		async invite(claims: AccessClaims, input: { email: string; roleId: string }, caller: Caller) {
			await limitActor(claims.sub);
			// The limiter uses an independent connection. Do not hold the tenant row while
			// waiting for it. Check the manager again under the lock before writing.
			const workspace = await withPermission(db, claims, 'team.manage', async (_tx, scope) => scope.tenantId);
			await enforceRateLimit(limiter, `invite:tenant:${workspace}`, 30);
			const { invitation, delivery } = await withSettingsAccess(
				db,
				claims,
				'team.manage',
				async (tx, tenantId, actor) => {
					const role = await invitationRole(tx, tenantId, actor, input.roleId, 'invite');
					const current = now();
					const invitation = await createPending(tx, tenantId, claims.sub, input, current);
					const delivery = await issueInvitation(tx, invitation, role.name, current);
					await audit(
						tx,
						{ action: 'invitation.created', actorId: claims.sub, tenantId, target: invitation.id },
						caller,
					);
					return { invitation, delivery };
				},
			);
			await send(delivery, caller.locale);
			return invitationDto(invitation);
		},
		async resend(claims: AccessClaims, id: string, caller: Caller) {
			await limitActor(claims.sub);
			await enforceRateLimit(limiter, `invite:resend:${id}`, 5);
			const delivery = await withSettingsAccess(db, claims, 'team.manage', async (tx, tenantId, actor) => {
				const row = await pendingInvitation(tx, tenantId, id);
				const role = await invitationRole(tx, tenantId, actor, row.roleId, 'resend');
				const current = now();
				await changeInvitation(tx, row, 'resend', current);
				const delivery = await issueInvitation(tx, row, role.name, current);
				await audit(tx, { tenantId, actorId: claims.sub, action: 'invitation.resent', target: id }, caller);
				return delivery;
			});
			await send(delivery, caller.locale);
		},
		revokeInvitation(claims: AccessClaims, id: string, caller: Caller) {
			return withSettingsAccess(db, claims, 'team.manage', async (tx, tenantId, actor) => {
				const row = await pendingInvitation(tx, tenantId, id);
				await invitationRole(tx, tenantId, actor, row.roleId, 'revoke');
				await changeInvitation(tx, row, 'revoke', now());
				await audit(tx, { tenantId, actorId: claims.sub, action: 'invitation.revoked', target: id }, caller);
			});
		},
	};
}

function invitationDto(row: InvitationRow) {
	return {
		id: row.id,
		invitedBy: row.invitedBy,
		createdAt: row.createdAt.toISOString(),
		email: row.email,
		roleId: row.roleId,
		status: row.status,
		expiresAt: row.expiresAt.toISOString(),
	};
}
