import { uuid } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import { hashPassword } from '../../passwords.ts';
import { enforceRateLimit } from '../../rate-limit.ts';
import { audit } from '../audit.ts';
import type { Caller, Services } from '../context.ts';
import { consumeCode, issueCode, useUp } from './one-time.ts';
import type { OpenedSession, SessionService } from './sessions.ts';
import { lockCredentials } from './credentials.ts';
import { completeSignIn } from './session-opening.ts';
import { sendVerification } from './verification-mail.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'mailer' | 'limiter'>;
type Sessions = Pick<SessionService, 'openIn'>;

export class Registration {
	readonly #services: Dependencies;
	readonly #sessions: Sessions;

	constructor(services: Dependencies, sessions: Sessions) {
		this.#services = services;
		this.#sessions = sessions;
	}

	async signUp(input: { firstName: string; lastName: string; email: string; password: string }, caller: Caller) {
		await enforceRateLimit(this.#services.limiter, `sign-up:${caller.ip}`, 10);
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
		return { verificationId: await sendVerification(this.#services.mailer, input.email, caller.locale, verification) };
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
			return completeSignIn(this.#sessions, tx, userId, caller);
		});
		if (outcome.status === 'invalid') throw new ApiError(400, 'error.ws.invalid_code');
		if (outcome.status === 'requires_sign_in') throw new ApiError(401, 'error.verified_sign_in_required');
		return outcome.session;
	}

	/** A fresh code for the same sign-up; the old verification id stops working. */
	async resendVerification(verificationId: string, caller: Caller) {
		await enforceRateLimit(this.#services.limiter, `verify:ip:${caller.ip}`, 10);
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
		await enforceRateLimit(this.#services.limiter, `verify:user:${row.id}`, 3);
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
		return { verificationId: await sendVerification(this.#services.mailer, row.email, caller.locale, challenge) };
	}
}
