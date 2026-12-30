import type { SessionResponse } from '@clinks/contracts/account/sign-in';
import { type Tx } from '@clinks/db/scope';
import { uuid } from '../../crypto.ts';
import { ConcurrentRefreshError, unauthorized } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Caller, Services } from '../context.ts';
import { deviceSessions, lockSessionFamily } from './device-sessions.ts';
import { rotateRefreshToken, storeRefreshToken } from './refresh-tokens.ts';
import { firstTenant, sessionTenant } from './session-tenants.ts';

type SessionDependencies = Pick<Services, 'db' | 'now'> & { tokens: Pick<Services['tokens'], 'issue'> };

export type OpenedSession = SessionResponse & { refreshToken: string; familyId: string };

export type SessionService = ReturnType<typeof sessionService>;
/**
 * Signed-in devices. Each device is a family of refresh tokens: every refresh replaces the token, and
 * presenting a replaced token again (stolen and used twice) revokes the whole family.
 */

export function sessionService(services: SessionDependencies) {
	const devices = deviceSessions(services);

	async function access(
		userId: string,
		familyId: string,
		member: Awaited<ReturnType<typeof sessionTenant>>,
	): Promise<SessionResponse> {
		const role = member?.role ?? null;
		const tenantId = member?.role ? member.tenantId : null;
		const { token, expiresAt } = await services.tokens.issue(
			{ sub: userId, tenant_id: tenantId, role, sid: familyId },
			services.now(),
		);
		// The device family and effective tenant are both public claims. Clients compare the pair
		// before retrying a request when another tab may have changed the refresh cookie.
		return { accessToken: token, scopeKey: familyId + '/' + (tenantId ?? ''), expiresAt: expiresAt.toISOString() };
	}

	/** Bind issuing the session to the credential transition that authorized it. */
	async function openIn(
		tx: Tx,
		userId: string,
		caller: Caller,
		preferredTenant: string | null = null,
	): Promise<OpenedSession> {
		const tenantId = preferredTenant ?? (await firstTenant(tx, userId));
		const member = await sessionTenant(tx, userId, tenantId);
		const familyId = uuid();
		const refreshToken = await storeRefreshToken(
			tx,
			{ familyId, userId, tenantId: member?.tenantId ?? null, caller },
			services.now(),
		);
		return { ...(await access(userId, familyId, member)), refreshToken, familyId };
	}

	return {
		...devices,
		openIn,
		open(userId: string, caller: Caller, preferredTenant: string | null = null) {
			return services.db.transaction().execute((tx) => openIn(tx, userId, caller, preferredTenant));
		},
		async refresh(refreshToken: string, caller: Caller): Promise<OpenedSession> {
			const outcome = await rotateRefreshToken(
				{ db: services.db, now: services.now, revokeFamily: devices.revokeFamily },
				refreshToken,
				caller,
			);
			// A detected reuse must commit its revocation before the API rejects the request.
			if (outcome.status === 'grace') throw new ConcurrentRefreshError();
			if (outcome.status !== 'ok') throw unauthorized();
			const { userId, familyId, member } = outcome;
			return { ...(await access(userId, familyId, member)), refreshToken: outcome.refreshToken, familyId };
		},
		/** Serialize a tenant switch with rotation and revocation on this device. */
		switchTenant(claims: AccessClaims, tenantId: string): Promise<SessionResponse> {
			return services.db.transaction().execute(async (tx) => {
				await lockSessionFamily(tx, claims.sid);
				const member = await sessionTenant(tx, claims.sub, tenantId);
				if (!member) throw unauthorized();
				const saved = await tx
					.updateTable('auth.refreshTokens')
					.set({ tenantId })
					.where('familyId', '=', claims.sid)
					.where('userId', '=', claims.sub)
					.where('revokedAt', 'is', null)
					.where('replacedAt', 'is', null)
					.where('expiresAt', '>', services.now())
					.executeTakeFirst();
				if (saved.numUpdatedRows === 0n) throw unauthorized();
				return access(claims.sub, claims.sid, member);
			});
		},
	};
}
