import type { SignInResponse } from '@clinks/contracts/account/sign-in';
import { setScope, type Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { ApiError, invalidCredentials } from '../../errors.ts';
import { unknownUserHash, verifyPassword } from '../../passwords.ts';
import { enforceRateLimit } from '../../rate-limit.ts';
import { audit } from '../audit.ts';
import type { Caller, Services, WithConfig } from '../context.ts';
import { issueCode } from './one-time.ts';
import { requestPhone } from './phone-login.ts';
import { completeSignIn } from './session-opening.ts';
import type { OpenedSession, SessionService } from './sessions.ts';
import { sendVerification } from './verification-mail.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'mailer' | 'limiter'> & WithConfig<'AUTH_REGULAR_LOGIN_MFA_PAUSED'>;
type Sessions = Pick<SessionService, 'openIn'>;

/** Like the API's sign-in response, but with the refresh token the route still has to deliver. */
export type SignInResult =
	Exclude<SignInResponse, { status: 'authenticated' }> | { status: 'authenticated'; session: OpenedSession };

const lockAfter = 5;
const lockFor = 15 * 60_000;

export class SignIn {
	readonly #services: Dependencies;
	readonly #sessions: Sessions;

	constructor(services: Dependencies, sessions: Sessions) {
		this.#services = services;
		this.#sessions = sessions;
	}

	async signIn(input: { email: string; password: string }, caller: Caller): Promise<SignInResult> {
		await enforceRateLimit(this.#services.limiter, `sign-in:ip:${caller.ip}`, 30);
		await enforceRateLimit(this.#services.limiter, `sign-in:email:${input.email}`, 10);
		const { db, now } = this.#services;
		const account = await db
			.selectFrom('users')
			.innerJoin('auth.credentials', 'auth.credentials.userId', 'users.id')
			.select(['users.id', 'users.email', 'passwordHash', 'lockedUntil'])
			.where('users.email', '=', input.email)
			.executeTakeFirst();
		if (!account) {
			await verifyPassword(unknownUserHash, input.password);
			throw invalidCredentials();
		}
		if (account.lockedUntil && account.lockedUntil > now()) throw new ApiError(423, 'error.account_locked');
		if (!(await verifyPassword(account.passwordHash, input.password))) {
			await this.#countFailure(account.id, caller);
			throw invalidCredentials();
		}
		const outcome = await db.transaction().execute(async (tx) => {
			// Recheck the verified hash while taking the same credential lock used by password resets.
			const credentials = await tx
				.updateTable('auth.credentials')
				.set({ failedAttempts: 0, lockedUntil: null })
				.where('userId', '=', account.id)
				.where('passwordHash', '=', account.passwordHash)
				.where((eb) => eb.or([eb('lockedUntil', 'is', null), eb('lockedUntil', '<=', now())]))
				.returning('totpEnabledAt')
				.executeTakeFirst();
			if (!credentials) throw invalidCredentials();
			const user = await tx
				.selectFrom('users')
				.select(['emailVerifiedAt', 'globalRole'])
				.where('id', '=', account.id)
				.executeTakeFirstOrThrow();
			if (!user.emailVerifiedAt)
				return {
					status: 'verify_email' as const,
					challenge: await issueCode(tx, { purpose: 'verify_email', userId: account.id, now: now() }),
				};
			const phone = await tx
				.selectFrom('auth.phoneDevices')
				.select('revokedAt')
				.where('userId', '=', account.id)
				.execute();
			if (
				(credentials.totpEnabledAt || phone.length > 0) &&
				(user.globalRole !== null || !(await this.#regularLoginMfaPaused(tx, account.id)))
			) {
				const challenge = await issueCode(tx, { purpose: 'two_factor', userId: account.id, now: now() });
				const match = phone.some((d) => !d.revokedAt)
					? await requestPhone(tx, account.id, challenge.id, now(), caller.device)
					: undefined;
				return { status: 'two_factor' as const, challengeId: challenge.id, ...(match ? { phone: match } : {}) };
			}
			return completeSignIn(this.#sessions, tx, account.id, caller);
		});
		if (outcome.status !== 'verify_email') return outcome;
		return {
			status: 'verify_email',
			verificationId: await sendVerification(this.#services.mailer, account.email, caller.locale, outcome.challenge),
		};
	}

	// Platform memberships are visible under the signed-in user's own RLS scope.
	async #regularLoginMfaPaused(tx: Tx, userId: string): Promise<boolean> {
		if (!this.#services.config.AUTH_REGULAR_LOGIN_MFA_PAUSED) return false;
		await setScope(tx, { tenantId: null, userId });
		const platformMembership = await tx
			.selectFrom('memberships')
			.select('id')
			.where('userId', '=', userId)
			.where('platformAccess', '=', true)
			.where('status', '=', 'active')
			.executeTakeFirst();
		return !platformMembership;
	}

	async #countFailure(userId: string, caller: Caller) {
		const now = this.#services.now();
		const lockUntil = new Date(now.getTime() + lockFor);
		const updated = await this.#services.db
			.updateTable('auth.credentials')
			.set({
				failedAttempts: sql<number>`CASE WHEN failed_attempts + 1 >= ${lockAfter} THEN 0 ELSE failed_attempts + 1 END`,
				lockedUntil: sql<Date | null>`CASE WHEN failed_attempts + 1 >= ${lockAfter} THEN ${lockUntil.toISOString()}::timestamptz ELSE locked_until END`,
			})
			.where('userId', '=', userId)
			.returning('lockedUntil')
			.executeTakeFirst();
		const locked = updated?.lockedUntil != null && updated.lockedUntil.getTime() >= lockUntil.getTime();
		await audit(this.#services.db, { action: locked ? 'auth.locked' : 'auth.sign_in_failed', actorId: userId }, caller);
	}
}
