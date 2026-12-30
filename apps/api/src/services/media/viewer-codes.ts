import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { inScope, type Tx } from '@clinks/db/scope';
import { viewerLimits } from '@clinks/domain/media-access';
import { sql } from 'kysely';
import { hashSecret, randomCode, sameBytes, uuid } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import { defaultLimitWindow, enforceRateLimit } from '../../rate-limit.ts';
import type { Caller, Services, WithSecrets } from '../context.ts';
import { openViewer, physioViewer, viewerScope } from './viewer-identity.ts';
import { claimInvitation, viewerAdmission } from './viewer-tickets.ts';

const badCode = () => new ApiError(400, 'error.ws.invalid_code');
type Dependencies = Pick<Services, 'db' | 'limiter' | 'now'> & WithSecrets<'deriveToken'>;
type Notify = (tx: Tx, context: ViewerContext, email: string, code: string) => Promise<void>;

export function viewerCodes(services: Dependencies, notify: Notify) {
	const now = services.now;
	function codeDigest(id: string, code: string) {
		return hashSecret(services.secrets.deriveToken(id + ':' + code, 'media-viewer-code'));
	}

	// Return null for a wrong code so the failed attempt commits in this transaction.
	async function check(tx: Tx, context: ViewerContext, id: string, code: string) {
		const c = await tx
			.selectFrom('auth.mediaViewerTickets')
			.select(['email', 'digest', 'expiresAt', 'partyId', 'parentId'])
			.where('id', '=', id)
			.where('scope', '=', context.scope)
			.where('purpose', '=', 'code')
			.where('usedAt', 'is', null)
			.where('tenantId', '=', context.tenantId)
			.where('attempts', '<', viewerLimits.codeAttempts)
			.forUpdate()
			.executeTakeFirst();
		if (!c || c.expiresAt <= now()) return null;
		await tx
			.updateTable('auth.mediaViewerTickets')
			.set({ attempts: sql`attempts+1` })
			.where('id', '=', id)
			.execute();
		if (!sameBytes(c.digest, codeDigest(id, code))) return null;

		const invitation = await viewerAdmission(
			tx,
			context,
			c.email,
			now,
			c.parentId ? { id: c.parentId, partyId: c.partyId } : undefined,
		);
		const viewer = await physioViewer(tx, context, c.email, invitation?.partyId ?? null, now());
		// Both the invitation and viewer row may have been locked by another request.
		// Throw on expiry here to roll back the identity change and leave both tickets unused.
		const time = now();
		if (c.expiresAt <= time) throw badCode();
		if (invitation) await claimInvitation(tx, invitation, time);
		await tx.updateTable('auth.mediaViewerTickets').set({ usedAt: time }).where('id', '=', id).execute();
		return openViewer(tx, services, context, viewer);
	}

	return {
		async start(context: ViewerContext, email: string, invitation: string | undefined, caller: Caller) {
			if (caller.ip) await enforceRateLimit(services.limiter, 'viewer-code-ip:' + caller.ip, 24);
			const id = uuid();
			await inScope(services.db, viewerScope(context), async (tx) => {
				let parent;
				try {
					parent = await viewerAdmission(tx, context, email, now, invitation ? { token: invitation } : undefined);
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
				if (parent && parent.expiresAt <= time) return;
				await tx
					.deleteFrom('auth.mediaViewerTickets')
					.where('tenantId', '=', context.tenantId)
					.where('scope', '=', context.scope)
					.where('expiresAt', '<=', time)
					.execute();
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
						expiresAt: new Date(time.getTime() + viewerLimits.codeMilliseconds),
					})
					.execute();
				await notify(tx, context, email, code);
			});
			return { id };
		},

		async confirm(context: ViewerContext, id: string, code: string, caller: Caller) {
			if (caller.ip) await enforceRateLimit(services.limiter, 'viewer-check-ip:' + caller.ip, 60);
			const result = await inScope(services.db, viewerScope(context), (tx) => check(tx, context, id, code));
			if (!result) throw badCode();
			return result;
		},
	};
}
