import type { Session } from '../../session/session.svelte.ts';
import { isSpitexFocused } from '../shell/focused-spitex.ts';

/** Where a person lands after signing in, based on their session. */
export function landingPath(
	session: Pick<Session, 'status' | 'isSuperAdministrator' | 'tenantId'> & {
		tenant?: { featureFlags: readonly string[] } | null;
		can?: Session['can'];
	},
): string {
	if (session.status === 'two_factor') return '/two-factor';
	if (session.status === 'verify_email') return '/verify-email';
	if (session.status !== 'authenticated') return '/login';
	if (session.isSuperAdministrator && !session.tenantId) return '/admin';
	if (!session.tenantId) return '/onboarding';
	if (isSpitexFocused(session)) return session.can?.('spitex.read') ? '/calendar?view=team' : '/calendar';
	return '/dashboard';
}
