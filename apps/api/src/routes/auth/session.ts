import type { RouteDeps } from '../../composition/index.ts';
import * as contract from '@clinks/contracts/account/sign-in';
import { ApiError, ConcurrentRefreshError } from '../../errors.ts';
import { getCookie } from 'hono/cookie';
import { body, empty, json, route, type Router } from '../helpers.ts';
import { clearRefreshCookie, presentedRefreshToken, refreshCookie, requireClientHeader } from '../../http/session.ts';

export function registerSessionRoutes(
	app: Router,
	{
		refreshSession,
		signOut,
		claims: claimsOf,
		caller,
		deliver,
	}: RouteDeps<'refreshSession' | 'signOut' | 'claims' | 'caller' | 'deliver'>,
) {
	app.openapi(
		route({
			method: 'post',
			path: '/auth/refresh',
			tags: ['auth'],
			request: body(contract.refreshRequest),
			responses: { 200: json(contract.sessionResponse) },
		}),
		async (c) => {
			const opened = await refreshSession(presentedRefreshToken(c, c.req.valid('json')), caller(c)).catch(
				(error: unknown) => {
					if (error instanceof ApiError && error.status === 401 && !(error instanceof ConcurrentRefreshError))
						clearRefreshCookie(c);
					throw error;
				},
			);
			return c.json(deliver(c, opened), 200);
		},
	);

	app.openapi(
		route({
			method: 'post',
			path: '/auth/sign-out',
			tags: ['auth'],
			request: body(contract.refreshRequest),
			responses: { 204: empty() },
		}),
		async (c) => {
			requireClientHeader(c);
			// The refresh token identifies the device even when the access token has already expired.
			const claims = await claimsOf(c);
			if (claims) await signOut.revokeFamily(claims.sub, claims.sid);
			const refreshToken = c.req.valid('json').refreshToken ?? getCookie(c, refreshCookie);
			if (refreshToken) await signOut.revokeByToken(refreshToken);
			clearRefreshCookie(c);
			return c.body(null, 204);
		},
	);
}
