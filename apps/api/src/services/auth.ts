import { requestPhone } from './phone.ts';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import { setScope, type Tx } from '@clinks/db/scope';
import type { SignInResponse } from '@clinks/contracts/auth';
import { encodeBase32UpperCaseNoPadding } from '@oslojs/encoding';
import { createTOTPKeyURI, verifyHOTP } from '@oslojs/otp';
import { sql } from 'kysely';
import { randomBytes } from 'node:crypto';
import { hashSecret, randomToken, recoveryCode, sameBytes, uuid } from '../crypto.ts';
import { ApiError, invalidCredentials } from '../errors.ts';
import { translate } from '../i18n.ts';
import { hashPassword, unknownUserHash, verifyPassword } from '../passwords.ts';
import { enforceRateLimit } from '../rate-limit.ts';
import type { AccessClaims } from '../tokens.ts';
import { audit } from './audit.ts';
import type { Caller, Services } from './context.ts';
import { twoFactorRequiredOf } from './two-factor-policy.ts';
import { consumeCode, findLink, issueCode, issueLink, openChallenge, useUp } from './one-time.ts';
import type { OpenedSession, SessionService } from './sessions.ts';

/** Like the API's sign-in response, but with the refresh token the route still has to deliver. */
export type SignInResult =
	Exclude<SignInResponse, { status: 'authenticated' }> | { status: 'authenticated'; session: OpenedSession };

const lockAfter = 5;
const lockFor = 15 * 60_000;
const recoveryCodeCount = 10;

/** Sign-up, sign-in with optional TOTP, email verification, password reset and two-factor setup. */
export class AuthService {
	readonly #services: Services;
	readonly #sessions: SessionService;

	constructor(services: Services, sessions: SessionService) {
		this.#services = services;
		this.#sessions = sessions;
	}

	async signUp(input: { firstName: string; lastName: string; email: string; password: string }, caller: Caller) {
		await this.#limit(`sign-up:${caller.ip}`, 10);
		const { db } = this.#services;
		const existing = await db.selectFrom('users').select('id').where('email', '=', input.email).executeTakeFirst();
		if (existing) throw new ApiError(409, 'error.email_taken', { email: 'error.email_taken' });
		const userId = uuid();
		const passwordHash = await hashPassword(input.password);
		const verification = await db.transaction().execute(async (tx) => {
			await tx
				.insertInto('users')
				.values({
					id: userId,
					email: input.email,
					firstName: input.firstName,
					lastName: input.lastName,
					locale: caller.locale,
					globalRole: null,
					emailVerifiedAt: null,
				})
				.execute()
				.catch((error: { code?: string }) => {
					if (error.code === '23505') throw new ApiError(409, 'error.email_taken', { email: 'error.email_taken' });
					throw error;
				});
			await tx
				.insertInto('auth.credentials')
				.values({ userId, passwordHash, totpSecret: null, totpEnabledAt: null, lockedUntil: null })
				.execute();
			return issueCode(tx, { purpose: 'verify_email', userId, now: this.#services.now() });
		});
		await audit(db, { action: 'auth.sign_up', actorId: userId }, caller);
		return { verificationId: await this.#sendVerification(input.email, caller.locale, verification) };
	}

	async signIn(input: { email: string; password: string }, caller: Caller): Promise<SignInResult> {
		await this.#limit(`sign-in:ip:${caller.ip}`, 30);
		await this.#limit(`sign-in:email:${input.email}`, 10);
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
			return this.#signedIn(tx, account.id, caller);
		});
		if (outcome.status !== 'verify_email') return outcome;
		return {
			status: 'verify_email',
			verificationId: await this.#sendVerification(account.email, caller.locale, outcome.challenge),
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

	async makePhoneLink(claims: AccessClaims, input: { password: string; code?: string }) {
		await this.#limit('phone:start:' + claims.sub, 5);
		return this.#services.db.transaction().execute(async (tx) => {
			const cred = await lockCredentials(tx, claims.sub);
			if (!(await verifyPassword(cred.passwordHash, input.password)))
				throw new ApiError(400, 'error.ws.wrong_password');
			if (
				(cred.totpEnabledAt ||
					(await tx
						.selectFrom('auth.phoneDevices')
						.select('id')
						.where('userId', '=', claims.sub)
						.where('revokedAt', 'is', null)
						.executeTakeFirst())) &&
				(!input.code || !(await this.#checkSecondFactor(tx, cred, input.code)))
			)
				throw new ApiError(400, 'error.ws.invalid_code');
			const token = randomToken();
			await tx.deleteFrom('auth.phoneLinks').where('userId', '=', claims.sub).execute();
			await tx
				.insertInto('auth.phoneLinks')
				.values({
					id: uuid(),
					userId: claims.sub,
					tokenHash: hashSecret(token),
					expiresAt: new Date(this.#services.now().getTime() + 120000),
				})
				.execute();
			return { token };
		});
	}
	async revokePhone(claims: AccessClaims, id: string, caller: Caller) {
		return this.#services.db.transaction().execute(async (tx) => {
			await lockCredentials(tx, claims.sub);
			const device = await tx
				.updateTable('auth.phoneDevices')
				.set({ revokedAt: this.#services.now() })
				.where('id', '=', id)
				.where('userId', '=', claims.sub)
				.where('revokedAt', 'is', null)
				.returning('familyId')
				.executeTakeFirst();
			if (!device) throw new ApiError(404, 'error.ws.not_found');
			await this.#sessions.revokeFamily(claims.sub, device.familyId, tx);
			await tx.deleteFrom('auth.phoneLinks').where('userId', '=', claims.sub).execute();
			await tx
				.updateTable('auth.oneTimeTokens')
				.set({ usedAt: this.#services.now() })
				.where('userId', '=', claims.sub)
				.where('purpose', '=', 'two_factor')
				.where('usedAt', 'is', null)
				.execute();
			await audit(tx, { actorId: claims.sub, action: 'auth.phone_revoked', target: id }, caller);
		});
	}
	async pollPhone(input: { challengeId: string; secret: string }, caller: Caller) {
		await this.#limit('phone:poll:' + caller.ip, 300);
		const denied = { status: 'denied' as const };
		return this.#services.db.transaction().execute(async (tx) => {
			const request = await tx
				.selectFrom('auth.phoneRequests')
				.selectAll()
				.where('id', '=', input.challengeId)
				.executeTakeFirst();
			if (
				!request ||
				!sameBytes(request.browserHash, hashSecret(input.secret)) ||
				request.expiresAt <= this.#services.now() ||
				request.state === 'denied'
			)
				return denied;
			if (request.state === 'pending') return { status: 'pending' as const };
			await lockCredentials(tx, request.userId);
			if (request.expiresAt <= this.#services.now() || !(await useUp(tx, input.challengeId, this.#services.now())))
				return denied;
			return this.#signedIn(tx, request.userId, caller, true);
		});
	}
	async confirmTwoFactor(input: { challengeId: string; code: string }, caller: Caller): Promise<OpenedSession> {
		await this.#limit(`two-factor:ip:${caller.ip}`, 20);
		const challenge = await openChallenge(this.#services.db, input.challengeId, this.#services.now());
		return this.#services.db.transaction().execute(async (tx) => {
			const credentials = await lockCredentials(tx, challenge.userId);
			if (!(await this.#checkSecondFactor(tx, credentials, input.code)))
				throw new ApiError(400, 'error.ws.invalid_code');
			if (!(await useUp(tx, input.challengeId, this.#services.now()))) throw new ApiError(400, 'error.ws.invalid_code');
			return (await this.#signedIn(tx, challenge.userId, caller, true)).session;
		});
	}

	async verifyEmail(input: { verificationId: string; code: string }, caller: Caller): Promise<OpenedSession> {
		const { db, now } = this.#services;
		const outcome = await db.transaction().execute(async (tx) => {
			const owner = await tx
				.selectFrom('auth.oneTimeTokens')
				.select('userId')
				.where('id', '=', input.verificationId)
				.where('purpose', '=', 'verify_email')
				.executeTakeFirst();
			if (!owner?.userId) throw new ApiError(400, 'error.ws.invalid_code');
			const userId = owner.userId;
			const credentials = await lockCredentials(tx, userId);
			// Return a failed guess so its attempt counter is committed.
			if (!(await consumeCode(tx, input.verificationId, 'verify_email', input.code, now())))
				return { status: 'invalid' as const };
			const activated = await tx
				.updateTable('users')
				.set({ emailVerifiedAt: now(), updatedAt: now() })
				.where('id', '=', userId)
				.where('emailVerifiedAt', 'is', null)
				.executeTakeFirst();
			if (!activated.numUpdatedRows) return { status: 'invalid' as const };
			await tx
				.updateTable('auth.oneTimeTokens')
				.set({ usedAt: now() })
				.where('userId', '=', userId)
				.where('purpose', '=', 'verify_email')
				.where('usedAt', 'is', null)
				.execute();
			// Accounts with an enrolled factor must now complete their normal sign-in flow.
			if (
				credentials.totpEnabledAt ||
				(await tx.selectFrom('auth.phoneDevices').select('id').where('userId', '=', userId).executeTakeFirst())
			)
				return { status: 'requires_sign_in' as const };
			return this.#signedIn(tx, userId, caller);
		});
		if (outcome.status === 'invalid') throw new ApiError(400, 'error.ws.invalid_code');
		if (outcome.status === 'requires_sign_in') throw new ApiError(401, 'error.verified_sign_in_required');
		return outcome.session;
	}

	/** A fresh code for the same sign-up; the old verification id stops working. */
	async resendVerification(verificationId: string, caller: Caller) {
		await this.#limit(`verify:ip:${caller.ip}`, 10);
		const { db, now } = this.#services;
		const current = now();
		const row = await db
			.selectFrom('auth.oneTimeTokens')
			.innerJoin('users', 'users.id', 'auth.oneTimeTokens.userId')
			.select(['users.id', 'users.email', 'users.emailVerifiedAt', 'auth.oneTimeTokens.usedAt'])
			.where('auth.oneTimeTokens.id', '=', verificationId)
			.where('purpose', '=', 'verify_email')
			.executeTakeFirst();
		if (!row || row.usedAt || row.emailVerifiedAt) throw new ApiError(400, 'error.ws.invalid_code');
		await this.#limit(`verify:user:${row.id}`, 3);
		const challenge = await db.transaction().execute(async (tx) => {
			await lockCredentials(tx, row.id);
			const account = await tx
				.selectFrom('users')
				.select('emailVerifiedAt')
				.where('id', '=', row.id)
				.executeTakeFirstOrThrow();
			if (account.emailVerifiedAt || !(await useUp(tx, verificationId, current)))
				throw new ApiError(400, 'error.ws.invalid_code');
			return issueCode(tx, { purpose: 'verify_email', userId: row.id, now: current });
		});
		return { verificationId: await this.#sendVerification(row.email, caller.locale, challenge) };
	}

	/** Answers the same whether the address exists or not. */
	async requestPasswordReset(email: string, caller: Caller) {
		await this.#limit(`reset:ip:${caller.ip}`, 10);
		await this.#limit(`reset:email:${email}`, 3);
		const { db, now, mailer, config } = this.#services;
		const user = await db.selectFrom('users').select(['id', 'locale']).where('email', '=', email).executeTakeFirst();
		if (!user) return;
		const { token } = await db.transaction().execute(async (tx) => {
			await lockCredentials(tx, user.id);
			return issueLink(tx, { purpose: 'reset_password', userId: user.id, now: now() });
		});
		const locale = user.locale === 'en-US' ? 'en-US' : 'de-CH';
		await mailer.send({
			to: email,
			subject: translate(locale, 'mail.reset_password.subject'),
			text: translate(locale, 'mail.reset_password.body', {
				link: webLink(config.WEB_ORIGIN, publicRoutes.passwordReset(token)),
			}),
		});
		await audit(db, { action: 'auth.password_reset_requested', actorId: user.id }, caller);
	}

	/** The link proves the mailbox, so it also verifies the address and lifts a lock. */
	async resetPassword(input: { token: string; password: string }, caller: Caller) {
		const { db, now } = this.#services;
		const link = await findLink(db, 'reset_password', input.token, now());
		if (!link?.userId) throw new ApiError(400, 'error.reset_link_invalid');
		const userId = link.userId;
		const passwordHash = await hashPassword(input.password);
		await db.transaction().execute(async (tx) => {
			await lockCredentials(tx, userId);
			const current = now();
			if (!(await useUp(tx, link.id, current))) throw new ApiError(400, 'error.reset_link_invalid');
			await tx
				.updateTable('auth.credentials')
				.set({ passwordHash, passwordChangedAt: current, failedAttempts: 0, lockedUntil: null })
				.where('userId', '=', userId)
				.execute();
			await tx
				.updateTable('users')
				.set((eb) => ({ emailVerifiedAt: eb.fn.coalesce('emailVerifiedAt', eb.val(current)) }))
				.where('id', '=', userId)
				.execute();
			await invalidateChallenges(tx, userId, current);
			await this.#sessions.revokeAll(userId, null, tx);
			await audit(tx, { action: 'auth.password_reset', actorId: userId }, caller);
		});
	}

	async changePassword(claims: AccessClaims, input: { currentPassword: string; newPassword: string }, caller: Caller) {
		await this.#limit(`password:${claims.sub}`, 5);
		const { db, now } = this.#services;
		const credentials = await this.#credentials(claims.sub);
		if (!(await verifyPassword(credentials.passwordHash, input.currentPassword)))
			throw new ApiError(400, 'error.ws.wrong_password', { currentPassword: 'error.ws.wrong_password' });
		const passwordHash = await hashPassword(input.newPassword);
		await db.transaction().execute(async (tx) => {
			const changed = await tx
				.updateTable('auth.credentials')
				.set({ passwordHash, passwordChangedAt: now() })
				.where('passwordHash', '=', credentials.passwordHash)
				.where('userId', '=', claims.sub)
				.executeTakeFirst();
			if (!changed.numUpdatedRows) throw new ApiError(400, 'error.ws.wrong_password');
			await invalidateChallenges(tx, claims.sub, now());
			await this.#sessions.revokeAll(claims.sub, claims.sid, tx);
			await audit(tx, { action: 'auth.password_changed', actorId: claims.sub }, caller);
		});
	}

	/** Stores a new encrypted secret that becomes active once a code from it is confirmed. */
	async setUpTwoFactor(claims: AccessClaims) {
		return this.#services.db.transaction().execute(async (tx) => {
			const credentials = await lockCredentials(tx, claims.sub);
			if (credentials.totpEnabledAt) throw new ApiError(409, 'error.two_factor_enabled');
			const secret = randomBytes(20);
			const sealed = await this.#sealTotpSecret(claims.sub, secret);
			await tx
				.updateTable('auth.credentials')
				.set({ totpSecret: sealed, totpLastStep: null })
				.where('userId', '=', claims.sub)
				.execute();
			const user = await tx.selectFrom('users').select('email').where('id', '=', claims.sub).executeTakeFirstOrThrow();
			return {
				secret: encodeBase32UpperCaseNoPadding(secret),
				otpauthUri: createTOTPKeyURI('CLinks', user.email, secret, 30, 6),
			};
		});
	}

	async enableTwoFactor(claims: AccessClaims, code: string, caller: Caller) {
		await this.#limit(`two-factor:enable:${claims.sub}`, 10);
		return this.#services.db.transaction().execute(async (tx) => {
			const credentials = await lockCredentials(tx, claims.sub);
			if (!credentials.totpSecret || credentials.totpEnabledAt)
				throw new ApiError(400, 'error.ws.invalid_code', { code: 'error.ws.invalid_code' });
			const secret = await this.#decodeTotpSecret(claims.sub, credentials.totpSecret);
			const current = this.#services.now();
			const step = matchingTotpStep(secret, code, current);
			if (step === null) throw new ApiError(400, 'error.ws.invalid_code', { code: 'error.ws.invalid_code' });
			const codes = Array.from({ length: recoveryCodeCount }, recoveryCode);
			await tx
				.updateTable('auth.credentials')
				.set({ totpEnabledAt: current, totpLastStep: String(step) })
				.where('userId', '=', claims.sub)
				.execute();
			await tx.deleteFrom('auth.recoveryCodes').where('userId', '=', claims.sub).execute();
			await tx
				.insertInto('auth.recoveryCodes')
				.values(codes.map((value) => ({ id: uuid(), userId: claims.sub, codeHash: hashSecret(value), usedAt: null })))
				.execute();
			await audit(tx, { action: 'auth.two_factor_enabled', actorId: claims.sub }, caller);
			return { recoveryCodes: codes };
		});
	}

	async disableTwoFactor(claims: AccessClaims, input: { code: string; password: string }, caller: Caller) {
		await this.#limit(`two-factor:disable:${claims.sub}`, 5);
		return this.#services.db.transaction().execute(async (tx) => {
			const credentials = await lockCredentials(tx, claims.sub);
			if (!(await verifyPassword(credentials.passwordHash, input.password)))
				throw new ApiError(400, 'error.ws.wrong_password', { password: 'error.ws.wrong_password' });
			if (
				await tx
					.selectFrom('auth.phoneDevices')
					.select('id')
					.where('userId', '=', claims.sub)
					.where('revokedAt', 'is', null)
					.executeTakeFirst()
			)
				throw new ApiError(409, 'error.two_factor_enabled');
			if (await twoFactorRequiredOf(tx, claims.sub)) throw new ApiError(409, 'error.two_factor_required');
			if (!(await this.#checkSecondFactor(tx, credentials, input.code)))
				throw new ApiError(400, 'error.ws.invalid_code', { code: 'error.ws.invalid_code' });
			await tx
				.updateTable('auth.credentials')
				.set({ totpSecret: null, totpEnabledAt: null, totpLastStep: null })
				.where('userId', '=', claims.sub)
				.execute();
			await tx.deleteFrom('auth.recoveryCodes').where('userId', '=', claims.sub).execute();
			// Once explicit disablement succeeded, a previously revoked phone must
			// not prompt for a recovery code that was just removed.
			await tx.deleteFrom('auth.phoneDevices').where('userId', '=', claims.sub).execute();
			await tx.deleteFrom('auth.phoneLinks').where('userId', '=', claims.sub).execute();
			await audit(tx, { action: 'auth.two_factor_disabled', actorId: claims.sub }, caller);
		});
	}

	async #signedIn(
		tx: Tx,
		userId: string,
		caller: Caller,
		twoFactor = false,
	): Promise<SignInResult & { status: 'authenticated' }> {
		const session = await this.#sessions.openIn(tx, userId, caller);
		await audit(
			tx,
			{ action: 'auth.sign_in', actorId: userId, ...(twoFactor && { meta: { twoFactor: true } }) },
			caller,
		);
		return { status: 'authenticated', session };
	}

	async #sendVerification(email: string, locale: Caller['locale'], { id, code }: { id: string; code: string }) {
		await this.#services.mailer.send({
			to: email,
			subject: translate(locale, 'mail.verify_email.subject'),
			text: translate(locale, 'mail.verify_email.body', { code }),
		});
		return id;
	}

	/** A TOTP code (accepted at most once per 30s step), or an unused recovery code (consumed once). */
	async #checkSecondFactor(
		tx: Tx,
		credentials: Awaited<ReturnType<typeof lockCredentials>>,
		code: string,
	): Promise<boolean> {
		const userId = credentials.userId;

		const trimmed = code.trim();
		if (/^[0-9]{6}$/.test(trimmed)) {
			if (!credentials.totpSecret || !credentials.totpEnabledAt) return false;
			const secret = await this.#decodeTotpSecret(userId, credentials.totpSecret);
			const step = matchingTotpStep(secret, trimmed, this.#services.now());
			if (step === null) return false;
			const claimed = await tx
				.updateTable('auth.credentials')
				.set({ totpLastStep: String(step) })
				.where('userId', '=', userId)
				.where((eb) => eb.or([eb('totpLastStep', 'is', null), eb('totpLastStep', '<', String(step))]))
				.executeTakeFirst();
			return claimed.numUpdatedRows === 1n;
		}
		const hash = hashSecret(trimmed.toLowerCase());
		const recovery = await tx
			.selectFrom('auth.recoveryCodes')
			.select(['id', 'codeHash'])
			.where('userId', '=', userId)
			.where('usedAt', 'is', null)
			.execute();
		const match = recovery.find((row) => sameBytes(row.codeHash, hash));
		if (!match) return false;
		const spent = await tx
			.updateTable('auth.recoveryCodes')
			.set({ usedAt: this.#services.now() })
			.where('id', '=', match.id)
			.where('usedAt', 'is', null)
			.executeTakeFirst();
		return spent.numUpdatedRows === 1n;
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

	async #sealTotpSecret(userId: string, secret: Uint8Array): Promise<Buffer> {
		const sealed = await this.#services.secrets.seal(Buffer.from(secret).toString('base64'), `totp:${userId}`);
		return Buffer.from(sealed, 'utf8');
	}

	async #decodeTotpSecret(userId: string, raw: Uint8Array): Promise<Uint8Array> {
		// Unsealed 20-byte rows created before encryption at rest remain readable until re-enrolled.
		if (raw.length === 20) return raw;
		const base64 = await this.#services.secrets.open(Buffer.from(raw).toString('utf8'), `totp:${userId}`);
		return Buffer.from(base64, 'base64');
	}

	async #credentials(userId: string) {
		return this.#services.db
			.selectFrom('auth.credentials')
			.selectAll()
			.where('userId', '=', userId)
			.executeTakeFirstOrThrow();
	}

	async #limit(key: string, limit: number) {
		await enforceRateLimit(this.#services.limiter, key, limit);
	}
}

function matchingTotpStep(secret: Uint8Array, code: string, now: Date): number | null {
	const trimmed = code.trim();
	const current = Math.floor(now.getTime() / 30_000);
	for (const step of [current - 1, current, current + 1]) {
		if (step >= 0 && verifyHOTP(secret, BigInt(step), 6, trimmed)) return step;
	}
	return null;
}

function lockCredentials(tx: Tx, userId: string) {
	return tx
		.selectFrom('auth.credentials')
		.selectAll()
		.where('userId', '=', userId)
		.forUpdate()
		.executeTakeFirstOrThrow();
}

function invalidateChallenges(tx: Tx, userId: string, now: Date) {
	return tx
		.updateTable('auth.oneTimeTokens')
		.set({ usedAt: now })
		.where('userId', '=', userId)
		.where('purpose', 'in', ['verify_email', 'reset_password', 'two_factor'])
		.where('usedAt', 'is', null)
		.execute();
}
