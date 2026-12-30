import { type Tx } from '@clinks/db/scope';
import { audit } from '../audit.ts';
import type { Caller } from '../context.ts';
import type { OpenedSession, SessionService } from './sessions.ts';

export async function completeSignIn(
	sessions: Pick<SessionService, 'openIn'>,
	tx: Tx,
	userId: string,
	caller: Caller,
	twoFactor = false,
): Promise<{ status: 'authenticated'; session: OpenedSession }> {
	const session = await sessions.openIn(tx, userId, caller);
	await audit(tx, { action: 'auth.sign_in', actorId: userId, ...(twoFactor && { meta: { twoFactor: true } }) }, caller);
	return { status: 'authenticated', session };
}
