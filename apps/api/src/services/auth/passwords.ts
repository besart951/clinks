import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import { ApiError } from '../../errors.ts';
import { translate } from '../../i18n.ts';
import { hashPassword, verifyPassword } from '../../passwords.ts';
import { enforceRateLimit } from '../../rate-limit.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services, WithConfig } from '../context.ts';
import { invalidateChallenges, lockCredentials } from './credentials.ts';
import { findLink, issueLink, useUp } from './one-time.ts';
import type { SessionService } from './sessions.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'mailer' | 'limiter'> & WithConfig<'WEB_ORIGIN'>;
type Sessions = Pick<SessionService, 'revokeAll'>;

export class Passwords {
	readonly #services: Dependencies;
	readonly #sessions: Sessions;

	constructor(services: Dependencies, sessions: Sessions) {
		this.#services = services;
		this.#sessions = sessions;
	}

	/** Answers the same whether the address exists or not. */
	async requestPasswordReset(email: string, caller: Caller) {
		await enforceRateLimit(this.#services.limiter, `reset:ip:${caller.ip}`, 10);
		await enforceRateLimit(this.#services.limiter, `reset:email:${email}`, 3);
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
		await enforceRateLimit(this.#services.limiter, `password:${claims.sub}`, 5);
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

	async #credentials(userId: string) {
		return this.#services.db
			.selectFrom('auth.credentials')
			.selectAll()
			.where('userId', '=', userId)
			.executeTakeFirstOrThrow();
	}
}
