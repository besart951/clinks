import type { Session } from '../../session/session.svelte.ts';

/** Where a person lands after signing in, based on their session. */
export function landingPath(session: Pick<Session, 'status' | 'isSuperAdministrator' | 'tenantId'>): string {
	if (session.status === 'two_factor') return '/two-factor';
	if (session.status === 'verify_email') return '/verify-email';
	if (session.status !== 'authenticated') return '/login';
	if (session.isSuperAdministrator && !session.tenantId) return '/admin';
	if (!session.tenantId) return '/onboarding';
	return '/dashboard';
}
