import { newRecoveryCodes, storeRecoveryCodes, spendRecoveryCode } from './recovery-codes.ts';
import { type Tx } from '@clinks/db/scope';
import { encodeBase32UpperCaseNoPadding } from '@oslojs/encoding';
import { createTOTPKeyURI, verifyHOTP } from '@oslojs/otp';
import { randomBytes } from 'node:crypto';
import { ApiError } from '../../errors.ts';
import { verifyPassword } from '../../passwords.ts';
import { enforceRateLimit } from '../../rate-limit.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services, WithSecrets } from '../context.ts';
import { openChallenge, useUp } from './one-time.ts';
import type { OpenedSession, SessionService } from './sessions.ts';
import { twoFactorRequiredOf } from './two-factor-policy.ts';
import { lockCredentials } from './credentials.ts';
import { completeSignIn } from './session-opening.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'limiter'> & WithSecrets<'seal' | 'open'>;
type Sessions = Pick<SessionService, 'openIn'>;

export class SecondFactor {
	readonly #services: Dependencies;
	readonly #sessions: Sessions;

	constructor(services: Dependencies, sessions: Sessions) {
		this.#services = services;
		this.#sessions = sessions;
	}

	async confirmTwoFactor(input: { challengeId: string; code: string }, caller: Caller): Promise<OpenedSession> {
		await enforceRateLimit(this.#services.limiter, `two-factor:ip:${caller.ip}`, 20);
		const challenge = await openChallenge(this.#services.db, input.challengeId, this.#services.now());
		return this.#services.db.transaction().execute(async (tx) => {
			const credentials = await lockCredentials(tx, challenge.userId);
			if (!(await this.check(tx, credentials, input.code))) throw new ApiError(400, 'error.ws.invalid_code');
			if (!(await useUp(tx, input.challengeId, this.#services.now()))) throw new ApiError(400, 'error.ws.invalid_code');
			return (await completeSignIn(this.#sessions, tx, challenge.userId, caller, true)).session;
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
		await enforceRateLimit(this.#services.limiter, `two-factor:enable:${claims.sub}`, 10);
		return this.#services.db.transaction().execute(async (tx) => {
			const credentials = await lockCredentials(tx, claims.sub);
			if (!credentials.totpSecret || credentials.totpEnabledAt)
				throw new ApiError(400, 'error.ws.invalid_code', { code: 'error.ws.invalid_code' });
			const secret = await this.#decodeTotpSecret(claims.sub, credentials.totpSecret);
			const current = this.#services.now();
			const step = matchingTotpStep(secret, code, current);
			if (step === null) throw new ApiError(400, 'error.ws.invalid_code', { code: 'error.ws.invalid_code' });
			const { codes, hashes } = newRecoveryCodes();
			await tx
				.updateTable('auth.credentials')
				.set({ totpEnabledAt: current, totpLastStep: String(step) })
				.where('userId', '=', claims.sub)
				.execute();
			await tx.deleteFrom('auth.recoveryCodes').where('userId', '=', claims.sub).execute();
			await storeRecoveryCodes(tx, claims.sub, hashes);
			await audit(tx, { action: 'auth.two_factor_enabled', actorId: claims.sub }, caller);
			return { recoveryCodes: codes };
		});
	}

	async disableTwoFactor(claims: AccessClaims, input: { code: string; password: string }, caller: Caller) {
		await enforceRateLimit(this.#services.limiter, `two-factor:disable:${claims.sub}`, 5);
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
			if (!(await this.check(tx, credentials, input.code)))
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

	/** A TOTP code (accepted at most once per 30s step), or an unused recovery code (consumed once). */
	async check(tx: Tx, credentials: Awaited<ReturnType<typeof lockCredentials>>, code: string): Promise<boolean> {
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
		return spendRecoveryCode(tx, userId, trimmed, this.#services.now());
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
}

function matchingTotpStep(secret: Uint8Array, code: string, now: Date): number | null {
	const trimmed = code.trim();
	const current = Math.floor(now.getTime() / 30_000);
	for (const step of [current - 1, current, current + 1]) {
		if (step >= 0 && verifyHOTP(secret, BigInt(step), 6, trimmed)) return step;
	}
	return null;
}
