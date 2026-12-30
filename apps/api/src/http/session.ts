import * as signInContract from '@clinks/contracts/account/sign-in';
import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { unauthorized } from '../errors.ts';
import { pickLocale } from '../i18n.ts';
import type { Caller, Services } from '../services/context.ts';
import type { OpenedSession, SessionService } from '../services/auth/sessions.ts';
import type { AccessClaims } from '../tokens.ts';
export const refreshCookie = 'clinks_refresh';
const refreshCookieSeconds = 30 * 24 * 60 * 60;

export async function claimsOf(
	c: Context,
	services: Pick<Services, 'tokens' | 'now'>,
	sessions: Pick<SessionService, 'isActive'>,
): Promise<AccessClaims | null> {
	const header = c.req.header('Authorization');
	if (!header?.startsWith('Bearer ')) return null;
	const claims = await services.tokens.verify(header.slice(7), services.now()).catch(() => null);
	return claims && (await sessions.isActive(claims)) ? claims : null;
}

export function callerOf(c: Context, trustProxy: boolean): Caller {
	// The last entry is the one Caddy appended; earlier ones come from the client and can be made up.
	const forwarded = trustProxy ? c.req.header('X-Forwarded-For')?.split(',').at(-1)?.trim() : undefined;
	let ip = forwarded ?? null;
	if (!ip) {
		try {
			ip = getConnInfo(c).remote.address ?? null;
		} catch {
			ip = null;
		}
	}
	return {
		ip,
		device: (c.req.header('User-Agent') ?? '').slice(0, 200),
		locale: pickLocale(c.req.header('Accept-Language')),
	};
}

/** Browsers get the refresh token as an HttpOnly cookie that scripts cannot read; native apps get it in the body. */
export function deliverSession(
	c: Context,
	opened: OpenedSession,
	cookieSecure: boolean,
): signInContract.SessionResponse {
	const session = { accessToken: opened.accessToken, scopeKey: opened.scopeKey, expiresAt: opened.expiresAt };
	if (c.req.header('X-Clinks-Client') === 'native') return { ...session, refreshToken: opened.refreshToken };
	setCookie(c, refreshCookie, opened.refreshToken, {
		httpOnly: true,
		secure: cookieSecure,
		sameSite: 'Strict',
		path: '/auth',
		maxAge: refreshCookieSeconds,
	});
	return session;
}

export function requireClientHeader(c: Context) {
	if (!c.req.header('X-Clinks-Client')) throw unauthorized();
}

/** The refresh token from the body (native) or the cookie (web). A custom header keeps forms of other sites out. */
export function presentedRefreshToken(c: Context, bodyInput: { refreshToken?: string }): string {
	requireClientHeader(c);
	const token = bodyInput.refreshToken ?? getCookie(c, refreshCookie);
	if (!token) throw unauthorized();
	return token;
}

export function clearRefreshCookie(c: Context) {
	deleteCookie(c, refreshCookie, { path: '/auth' });
}
