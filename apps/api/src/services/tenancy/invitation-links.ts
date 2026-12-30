import type { InvitationDetails } from '@clinks/contracts/account/invitations';
import { inScope } from '@clinks/db/scope';
import { uuid } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import { hashPassword } from '../../passwords.ts';
import type { AccessClaims } from '../../tokens.ts';
import { findLink } from '../auth/one-time.ts';
import type { OpenedSession, SessionService } from '../auth/sessions.ts';
import type { Caller, Services } from '../context.ts';
import { joinTeam } from './invitee.ts';

type Dependencies = Pick<Services, 'db' | 'now'>;
type Sessions = Pick<SessionService, 'open'>;

export class InvitationLinks {
	readonly #services: Dependencies;
	readonly #sessions: Sessions;

	constructor(services: Dependencies, sessions: Sessions) {
		this.#services = services;
		this.#sessions = sessions;
	}

	async invitationDetails(token: string): Promise<InvitationDetails> {
		const { invitation, tenant, role } = await this.#openInvitation(token);
		const account = await this.#services.db
			.selectFrom('users')
			.select('id')
			.where('email', '=', invitation.email)
			.executeTakeFirst();
		return {
			tenantName: tenant.name,
			email: invitation.email,
			roleName: role.name,
			expiresAt: invitation.expiresAt.toISOString(),
			hasAccount: account !== undefined,
		};
	}

	/**
	 * An existing account must be signed in as the invited address. A new address chooses a password
	 * here; the link proves the mailbox, so the account starts verified and is signed in at once.
	 */
	async acceptInvitation(
		token: string,
		input: { firstName: string; lastName: string; password?: string },
		claims: AccessClaims | null,
		caller: Caller,
	): Promise<{ tenantId: string; session?: OpenedSession }> {
		const { db, now } = this.#services;
		const { invitation, linkId } = await this.#openInvitation(token);
		const existing = await db
			.selectFrom('users')
			.select(['id', 'email', 'firstName', 'lastName'])
			.where('email', '=', invitation.email)
			.executeTakeFirst();
		if (existing && claims?.sub !== existing.id) {
			// A second, simultaneous accept finds the account the first one just created: the link is used, not foreign.
			await this.#openInvitation(token);
			throw new ApiError(403, 'error.invite_email_mismatch');
		}
		if (!existing && !input.password)
			throw new ApiError(400, 'error.validation', { password: 'error.ws.password_too_short' });
		const userId = existing?.id ?? uuid();
		const passwordHash = existing ? null : await hashPassword(input.password!);

		const person = existing ?? {
			id: userId,
			email: invitation.email,
			firstName: input.firstName,
			lastName: input.lastName,
		};
		await inScope(db, { tenantId: invitation.tenantId, userId }, (tx) =>
			joinTeam(tx, invitation, linkId, person, passwordHash, caller, now),
		);
		return existing
			? { tenantId: invitation.tenantId }
			: { tenantId: invitation.tenantId, session: await this.#sessions.open(userId, caller, invitation.tenantId) };
	}

	/** The pending invitation behind a link, with its tenant and role; the link names no tenant itself. */
	async #openInvitation(token: string) {
		const { db, now } = this.#services;
		const link = await findLink(db, 'invitation', token, now());
		if (!link?.tenantId || !link.invitationId) throw new ApiError(404, 'error.invitation_invalid');
		const { tenantId, invitationId } = link;
		return inScope(db, { tenantId, userId: null }, async (tx) => {
			const invitation = await tx
				.selectFrom('invitations')
				.selectAll()
				.where('id', '=', invitationId)
				.executeTakeFirst();
			if (!invitation || invitation.status === 'revoked') throw new ApiError(404, 'error.invitation_invalid');
			if (invitation.status === 'accepted') throw new ApiError(409, 'error.invitation_used');
			if (invitation.expiresAt <= now()) throw new ApiError(410, 'error.invitation_expired');
			const tenant = await tx.selectFrom('tenants').selectAll().where('id', '=', tenantId).executeTakeFirstOrThrow();
			const role = await tx
				.selectFrom('roles')
				.selectAll()
				.where('id', '=', invitation.roleId)
				.executeTakeFirstOrThrow();
			return { invitation, tenant, role, linkId: link.id };
		});
	}
}
