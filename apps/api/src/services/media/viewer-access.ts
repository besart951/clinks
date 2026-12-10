import { sql } from 'kysely';
import { inScope, asTenantSystem, type Tx } from '@clinks/db/scope';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { mediaPermission } from '@clinks/domain/media';
import { uuid, hashSecret, randomToken, randomCode, sameBytes } from '../../crypto.ts';
import { ApiError, forbidden, unauthorized } from '../../errors.ts';
import { defaultLimitWindow, enforceRateLimit } from '../../rate-limit.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Caller, Services } from '../context.ts';
import { requirePermission, withPermission } from '../permissions.ts';
import { audit } from '../audit.ts';
import { sendViewerMail } from './viewer-mail.ts';
import { openViewer, physioViewer, teamViewer, viewerModes, verifyRecipient } from './viewer-identity.ts';

const badCode = () => new ApiError(400, 'error.ws.invalid_code');
const invalidInvite = () => new ApiError(400, 'error.invitation_invalid');
const sys = (context: ViewerContext) => ({ tenantId: context.tenantId, userId: null });
export function viewerAccess(services: Services) {
	const now = services.now;
	function codeDigest(id: string, code: string) {
		return hashSecret(services.secrets.deriveToken(id + ':' + code, 'media-viewer-code'));
	}
	async function ticket(tx: Tx, context: ViewerContext, token: string, email: string) {
		const row = await tx
			.selectFrom('auth.mediaViewerTickets')
			.select(['id', 'partyId'])
			.where('tenantId', '=', context.tenantId)
			.where('scope', '=', context.scope)
			.where('purpose', '=', 'invite')
			.where('digest', '=', hashSecret(token))
			.where('email', '=', email)
			.where('usedAt', 'is', null)
			.where('expiresAt', '>', now())
			.forUpdate()
			.executeTakeFirst();
		if (!row?.partyId) throw invalidInvite();
		await verifyRecipient(tx, row.partyId, email);
		return row;
	}
	async function allowPhysio(tx: Tx, context: ViewerContext, email: string, invitation?: string) {
		if (context.scope !== 'physio') throw forbidden();
		const modes = await viewerModes(tx, context);
		if (invitation) {
			if (!modes.personalAssignments) throw forbidden();
			return ticket(tx, context, invitation, email);
		}
		const known = await tx
			.selectFrom('auth.mediaViewers')
			.select('id')
			.where('tenantId', '=', context.tenantId)
			.where('scope', '=', 'physio')
			.where('email', '=', email)
			.where('verifiedAt', 'is not', null)
			.executeTakeFirst();
		if ((!modes.sales || !modes.publicCatalog) && !known) throw unauthorized();
		return null;
	}

	return {
		async invite(claims: AccessClaims, input: { partyId: string; email: string }, caller: Caller) {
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
						current = now();
					await tx
						.updateTable('auth.mediaViewerTickets')
						.set({ usedAt: current })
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
							expiresAt: new Date(current.getTime() + 24 * 3600000),
						})
						.execute();
					await sendViewerMail(tx, services, member.tenantId, input.email, { invitation: token });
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
		},
		async start(context: ViewerContext, email: string, invitation: string | undefined, caller: Caller) {
			if (caller.ip) await enforceRateLimit(services.limiter, 'viewer-code-ip:' + caller.ip, 24);
			const id = uuid();
			await inScope(services.db, sys(context), async (tx) => {
				let parent;
				try {
					parent = await allowPhysio(tx, context, email, invitation);
				} catch (err) {
					if (err instanceof ApiError) return;
					throw err;
				}
				// Keep the public response identical for rejected addresses and exhausted delivery quotas.
				if (
					!(await services.limiter.attempt(
						'viewer-code-email:' + context.tenantId + ':' + hashSecret(email).toString('hex'),
						5,
						defaultLimitWindow,
					))
				)
					return;
				const code = randomCode(),
					time = now();
				await tx.deleteFrom('auth.mediaViewerTickets').where('expiresAt', '<=', time).execute();
				await tx
					.insertInto('auth.mediaViewerTickets')
					.values({
						...context,
						id,
						email,
						partyId: parent?.partyId ?? null,
						parentId: parent?.id ?? null,
						purpose: 'code',
						digest: codeDigest(id, code),
						usedAt: null,
						expiresAt: new Date(time.getTime() + 10 * 60000),
					})
					.execute();
				await sendViewerMail(tx, services, context.tenantId, email, { code });
			});
			return { id };
		},
		async confirm(context: ViewerContext, id: string, code: string, caller: Caller) {
			if (caller.ip) await enforceRateLimit(services.limiter, 'viewer-check-ip:' + caller.ip, 60);
			const result = await inScope(services.db, sys(context), async (tx) => {
				const time = now();
				const c = await tx
					.selectFrom('auth.mediaViewerTickets')
					.selectAll()
					.where('id', '=', id)
					.where('scope', '=', context.scope)
					.where('purpose', '=', 'code')
					.where('usedAt', 'is', null)
					.where('expiresAt', '>', time)
					.where('attempts', '<', 5)
					.forUpdate()
					.executeTakeFirst();
				if (!c) return null;
				await tx
					.updateTable('auth.mediaViewerTickets')
					.set({ attempts: sql`attempts+1` })
					.where('id', '=', id)
					.execute();
				if (!sameBytes(c.digest, codeDigest(id, code))) return null;
				if (c.parentId) {
					if (!(await viewerModes(tx, context)).personalAssignments) throw forbidden();
					const spent = await tx
						.updateTable('auth.mediaViewerTickets')
						.set({ usedAt: time })
						.where('id', '=', c.parentId)
						.where('purpose', '=', 'invite')
						.where('usedAt', 'is', null)
						.where('expiresAt', '>', time)
						.executeTakeFirst();
					if (!spent.numUpdatedRows) throw invalidInvite();
				} else await allowPhysio(tx, context, c.email);
				await tx.updateTable('auth.mediaViewerTickets').set({ usedAt: time }).where('id', '=', id).execute();
				return openViewer(tx, services, context, await physioViewer(tx, context, c.email, c.partyId, time));
			});
			if (!result) throw badCode();
			return result;
		},
		async account(claims: AccessClaims, context: ViewerContext, invitation?: string) {
			return inScope(services.db, sys(context), async (tx) => {
				const m = await viewerModes(tx, context);
				if (context.scope === 'spitex') {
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
				const email = u.email.toLowerCase(),
					i = await allowPhysio(tx, context, email, invitation);
				if (i) await tx.updateTable('auth.mediaViewerTickets').set({ usedAt: now() }).where('id', '=', i.id).execute();
				return openViewer(
					tx,
					services,
					context,
					await physioViewer(tx, context, email, i?.partyId ?? null, now()),
					claims,
				);
			});
		},
	};
}
