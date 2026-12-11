import { invitationMail } from '../invitation-mail.ts';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import { activeRole } from './permissions.ts';
import type { CreateTenantRequest, InvitationDetails, MeResponse } from '@clinks/contracts/auth';
import { administratorPermissions, roleGrants, userPermissions } from '@clinks/domain/permissions';
import type { Industry, ModuleKey, Permission } from '@clinks/domain/modules';
import { labelSuggestionsFor } from '@clinks/domain/contact-labels';
import type { InvitationRow, RoleRow, TenantRow, UserRow } from '@clinks/db/schema';
import { asTenantSystem, inScope, type Tx } from '@clinks/db/scope';
import { uuid } from '../crypto.ts';
import { ApiError, forbidden, unauthorized } from '../errors.ts';
import { translate } from '../i18n.ts';
import { hashPassword } from '../passwords.ts';
import { enforceRateLimit } from '../rate-limit.ts';
import type { AccessClaims } from '../tokens.ts';
import { audit } from './audit.ts';
import { addRoleTemplates, assertRoleAvailable } from './role-templates.ts';
import type { Caller, Services } from './context.ts';
import { findLink, issueLink, lifetimes, useUp } from './one-time.ts';
import { bootstrapEmployeeParty } from './party-loader.ts';
import type { OpenedSession, SessionService } from './sessions.ts';

const trialDays = 14;

/** The signed-in user's account, tenants created at onboarding, and invitations into a tenant. */
export class TenantService {
	readonly #services: Services;
	readonly #sessions: SessionService;

	constructor(services: Services, sessions: SessionService) {
		this.#services = services;
		this.#sessions = sessions;
	}

	async me(claims: AccessClaims): Promise<MeResponse> {
		return inScope(this.#services.db, { tenantId: null, userId: claims.sub }, async (tx) => {
			const user = await tx.selectFrom('users').selectAll().where('id', '=', claims.sub).executeTakeFirst();
			if (!user) throw unauthorized();
			const credentials = await tx
				.selectFrom('auth.credentials')
				.select('totpEnabledAt')
				.where('userId', '=', claims.sub)
				.executeTakeFirst();
			const memberships = await tx
				.selectFrom('memberships')
				.selectAll()
				.where('userId', '=', claims.sub)
				.where('status', '=', 'active')
				.orderBy('createdAt')
				.execute();
			const tenantIds = memberships.map((membership) => membership.tenantId);
			const tenants = tenantIds.length
				? await tx.selectFrom('tenants').selectAll().where('id', 'in', tenantIds).execute()
				: [];
			const roleIds = memberships.map((membership) => membership.roleId);
			const roles = roleIds.length ? await tx.selectFrom('roles').selectAll().where('id', 'in', roleIds).execute() : [];
			return {
				user: userDto(user, credentials?.totpEnabledAt != null),
				tenantId: claims.tenant_id && tenantIds.includes(claims.tenant_id) ? claims.tenant_id : null,
				tenants: tenants.map(tenantDto),
				roles: roles.map(roleDto),
				memberships: memberships.map(({ id, tenantId, userId, roleId, status, jobTitle }) => ({
					id,
					tenantId,
					userId,
					roleId,
					status,
					jobTitle,
				})),
			};
		});
	}

	/** Onboarding: a new tenant with the two built-in roles, and the caller as its administrator. */
	async create(claims: AccessClaims, input: CreateTenantRequest, caller: Caller): Promise<{ tenantId: string }> {
		const tenantId = uuid();
		const now = this.#services.now();
		await inScope(this.#services.db, { tenantId, userId: claims.sub }, async (tx) => {
			await tx
				.insertInto('tenants')
				.values({
					id: tenantId,
					name: input.name,
					industry: input.industry,
					plan: 'business',
					enabledModules: [...new Set(input.modules)],
					trialEndsAt: new Date(now.getTime() + trialDays * 86_400_000),
					onboardingCompleted: true,
				})
				.execute();
			const administrator = uuid();
			await tx
				.insertInto('roles')
				.values([
					{
						id: administrator,
						tenantId,
						name: translate(caller.locale, 'ui.ws.roles.default_administrator'),
						kind: 'administrator',
						permissions: [...administratorPermissions],
					},
					{
						id: uuid(),
						tenantId,
						name: translate(caller.locale, 'ui.ws.roles.default_user'),
						kind: 'user',
						permissions: [...userPermissions],
					},
				])
				.execute();
			await tx
				.insertInto('memberships')
				.values({ id: uuid(), tenantId, userId: claims.sub, roleId: administrator })
				.execute();
			const creator = await tx
				.selectFrom('users')
				.select(['email', 'firstName', 'lastName'])
				.where('id', '=', claims.sub)
				.executeTakeFirstOrThrow();
			await asTenantSystem(tx, { tenantId, userId: claims.sub }, () =>
				bootstrapEmployeeParty(tx, tenantId, { id: claims.sub, ...creator }),
			);
			await addRoleTemplates(tx, tenantId);
			await addLabelSuggestions(tx, tenantId, input.industry, input.modules);
			await audit(tx, { action: 'tenant.created', actorId: claims.sub, tenantId }, caller);
		});
		return { tenantId };
	}

	async invitations(claims: AccessClaims) {
		return this.#asManager(claims, async (tx, tenantId) => {
			const rows = await tx
				.selectFrom('invitations')
				.selectAll()
				.where('tenantId', '=', tenantId)
				.orderBy('createdAt', 'desc')
				.execute();
			return rows.map(invitationDto);
		});
	}

	async invite(claims: AccessClaims, input: { email: string; roleId: string }, caller: Caller) {
		await this.#limit(`invite:user:${claims.sub}`, 20);
		const { now } = this.#services;
		const { invitation, token, tenant, roleName } = await this.#asManager(claims, async (tx, tenantId) => {
			await this.#limit(`invite:tenant:${tenantId}`, 30);
			const role = await this.#manageableRole(tx, tenantId, claims.sub, input.roleId, true);
			const member = await tx
				.selectFrom('memberships')
				.innerJoin('users', 'users.id', 'memberships.userId')
				.select('memberships.id')
				.where('memberships.tenantId', '=', tenantId)
				.where('users.email', '=', input.email)
				.executeTakeFirst();
			if (member) throw new ApiError(409, 'error.ws.already_member', { email: 'error.ws.already_member' });
			const id = uuid();
			const row = await tx
				.insertInto('invitations')
				.values({
					id,
					tenantId,
					email: input.email,
					roleId: input.roleId,
					expiresAt: new Date(now().getTime() + lifetimes.invitation),
					invitedBy: claims.sub,
				})
				.returningAll()
				.executeTakeFirstOrThrow()
				.catch((error: { code?: string }) => {
					if (error.code === '23505') throw new ApiError(409, 'error.conflict');
					if (error.code === '23503') throw new ApiError(404, 'error.role_not_found');
					throw error;
				});
			const link = await issueLink(tx, { purpose: 'invitation', invitationId: id, tenantId, now: now() });
			const tenant = await tx
				.selectFrom('tenants')
				.select(['name', 'logoDataUrl'])
				.where('id', '=', tenantId)
				.executeTakeFirstOrThrow();
			await audit(tx, { action: 'invitation.created', actorId: claims.sub, tenantId, target: id }, caller);
			return { invitation: row, token: link.token, tenant, roleName: role.name };
		});
		await this.#sendInvitation(input.email, tenant, roleName, token, caller);
		return invitationDto(invitation);
	}

	async resend(claims: AccessClaims, id: string, caller: Caller) {
		await this.#limit(`invite:user:${claims.sub}`, 20);
		await this.#limit(`invite:resend:${id}`, 5);
		const { email, tenant, roleName, token } = await this.#asManager(claims, async (tx, tenantId) => {
			const existing = await tx
				.selectFrom('invitations')
				.select(['roleId'])
				.where('tenantId', '=', tenantId)
				.where('id', '=', id)
				.where('status', '=', 'pending')
				.executeTakeFirst();
			if (!existing) throw new ApiError(404, 'error.invitation_invalid');
			const role = await this.#manageableRole(tx, tenantId, claims.sub, existing.roleId, true);
			const row = await tx
				.updateTable('invitations')
				.set({ expiresAt: new Date(this.#services.now().getTime() + lifetimes.invitation) })
				.where('tenantId', '=', tenantId)
				.where('id', '=', id)
				.where('status', '=', 'pending')
				.returning(['email'])
				.executeTakeFirst();
			if (!row) throw new ApiError(404, 'error.invitation_invalid');
			await tx
				.updateTable('auth.oneTimeTokens')
				.set({ usedAt: this.#services.now() })
				.where('invitationId', '=', id)
				.where('usedAt', 'is', null)
				.execute();
			const link = await issueLink(tx, {
				purpose: 'invitation',
				invitationId: id,
				tenantId,
				now: this.#services.now(),
			});
			const tenant = await tx
				.selectFrom('tenants')
				.select(['name', 'logoDataUrl'])
				.where('id', '=', tenantId)
				.executeTakeFirstOrThrow();
			await audit(tx, { tenantId, actorId: claims.sub, action: 'invitation.resent', target: id }, caller);
			return { email: row.email, tenant, roleName: role.name, token: link.token };
		});
		await this.#sendInvitation(email, tenant, roleName, token, caller);
	}
	async #sendInvitation(
		email: string,
		tenant: { name: string; logoDataUrl: string | null },
		roleName: string,
		token: string,
		caller: Caller,
	) {
		await this.#services.mailer.send({
			to: email,
			...invitationMail({
				locale: caller.locale,
				tenant: tenant.name,
				role: roleName,
				logo: tenant.logoDataUrl,
				link: webLink(this.#services.config.WEB_ORIGIN, publicRoutes.invitation(token)),
			}),
		});
	}

	async revokeInvitation(claims: AccessClaims, id: string, caller: Caller) {
		await this.#asManager(claims, async (tx, tenantId) => {
			const existing = await tx
				.selectFrom('invitations')
				.select(['roleId'])
				.where('id', '=', id)
				.where('tenantId', '=', tenantId)
				.where('status', '=', 'pending')
				.executeTakeFirst();
			if (!existing) throw new ApiError(404, 'error.invitation_invalid');
			await this.#manageableRole(tx, tenantId, claims.sub, existing.roleId, false);
			const current = this.#services.now();
			const revoked = await tx
				.updateTable('invitations')
				.set({ status: 'revoked', updatedAt: current })
				.where('id', '=', id)
				.where('tenantId', '=', tenantId)
				.where('status', '=', 'pending')
				.executeTakeFirst();
			if (revoked.numUpdatedRows === 0n) throw new ApiError(404, 'error.invitation_invalid');
			await tx
				.updateTable('auth.oneTimeTokens')
				.set({ usedAt: current })
				.where('invitationId', '=', id)
				.where('usedAt', 'is', null)
				.execute();
			await audit(tx, { action: 'invitation.revoked', actorId: claims.sub, tenantId, target: id }, caller);
		});
	}

	async #manageableRole(tx: Tx, tenantId: string, actorUserId: string, roleId: string, checkAvailable: boolean) {
		const role = await tx
			.selectFrom('roles')
			.select(['id', 'permissions', 'kind', 'template', 'name'])
			.where('id', '=', roleId)
			.where('tenantId', '=', tenantId)
			.executeTakeFirst();
		if (!role) throw new ApiError(404, 'error.role_not_found', { roleId: 'error.role_not_found' });
		if (checkAvailable) await assertRoleAvailable(tx, tenantId, role);
		const actor = await activeRole(tx, tenantId, actorUserId);
		if (
			actor?.kind !== 'administrator' &&
			(role.kind === 'administrator' || role.permissions.some((p) => !roleGrants(actor, p as Permission)))
		)
			throw forbidden();
		return role;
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
		await inScope(db, { tenantId: invitation.tenantId, userId }, async (tx) => {
			const current = now();
			if (!(await useUp(tx, linkId, current))) throw new ApiError(409, 'error.invitation_used');
			const accepted = await tx
				.updateTable('invitations')
				.set({ status: 'accepted', updatedAt: current })
				.where('id', '=', invitation.id)
				.where('status', '=', 'pending')
				.executeTakeFirst();
			if (accepted.numUpdatedRows === 0n) throw new ApiError(409, 'error.invitation_used');
			if (passwordHash) {
				await tx
					.insertInto('users')
					.values({
						id: userId,
						email: invitation.email,
						firstName: input.firstName,
						lastName: input.lastName,
						locale: caller.locale,
						globalRole: null,
						emailVerifiedAt: current,
					})
					.execute()
					.catch((error: { code?: string }) => {
						if (error.code === '23505') throw new ApiError(409, 'error.email_taken');
						throw error;
					});
				await tx
					.insertInto('auth.credentials')
					.values({ userId, passwordHash, totpSecret: null, totpEnabledAt: null, lockedUntil: null })
					.execute();
			}
			await tx
				.insertInto('memberships')
				.values({ id: uuid(), tenantId: invitation.tenantId, userId, roleId: invitation.roleId })
				.execute()
				.catch((error: { code?: string }) => {
					if (error.code === '23505') throw new ApiError(409, 'error.ws.already_member');
					if (error.code === '23503') throw new ApiError(404, 'error.role_not_found');
					throw error;
				});
			// Read and written with the tenant's own view: the new member's role may not show them the directory.
			await asTenantSystem(tx, { tenantId: invitation.tenantId, userId }, () =>
				bootstrapEmployeeParty(tx, invitation.tenantId, {
					id: userId,
					email: existing?.email ?? invitation.email,
					firstName: existing?.firstName ?? input.firstName,
					lastName: existing?.lastName ?? input.lastName,
				}),
			);
			await audit(
				tx,
				{ action: 'invitation.accepted', actorId: userId, tenantId: invitation.tenantId, target: invitation.id },
				caller,
			);
		});
		return existing
			? { tenantId: invitation.tenantId }
			: { tenantId: invitation.tenantId, session: await this.#sessions.open(userId, caller, invitation.tenantId) };
	}

	async #limit(key: string, limit: number) {
		await enforceRateLimit(this.#services.limiter, key, limit);
	}

	/** Runs `work` in the caller's tenant, if their membership there may manage the team. */
	async #asManager<T>(claims: AccessClaims, work: (tx: Tx, tenantId: string) => Promise<T>): Promise<T> {
		const tenantId = claims.tenant_id;
		if (!tenantId) throw forbidden();
		return inScope(this.#services.db, { tenantId, userId: claims.sub }, async (tx) => {
			// The current membership counts, not the role in the token: it may be up to 15 minutes old.
			const role = await tx
				.selectFrom('memberships')
				.innerJoin('roles', 'roles.id', 'memberships.roleId')
				.select(['roles.kind', 'roles.permissions'])
				.where('memberships.tenantId', '=', tenantId)
				.where('memberships.userId', '=', claims.sub)
				.where('memberships.status', '=', 'active')
				.executeTakeFirst();
			if (!role || !roleGrants({ kind: role.kind, permissions: role.permissions as Permission[] }, 'team.manage'))
				throw forbidden();
			return work(tx, tenantId);
		});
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

function userDto(user: UserRow, twoFactorEnabled: boolean) {
	const { id, email, firstName, lastName, avatarColor, locale, globalRole } = user;
	return {
		id,
		email,
		firstName,
		lastName,
		avatarColor,
		locale,
		globalRole,
		avatarDataUrl: user.avatarDataUrl,
		notificationPreferences: user.notificationPreferences,
		mailSignature: user.mailSignature,
		emailVerified: user.emailVerifiedAt !== null,
		twoFactorEnabled,
	};
}

function tenantDto(tenant: TenantRow): MeResponse['tenants'][number] {
	return {
		id: tenant.id,
		name: tenant.name,
		industry: tenant.industry,
		brandColor: tenant.brandColor,
		logoDataUrl: tenant.logoDataUrl,
		address: tenant.address,
		vatNumber: tenant.vatNumber,
		iban: tenant.iban,
		qrIban: tenant.qrIban,
		invoiceSettings: tenant.invoiceSettings,
		locale: tenant.locale,
		timeZone: tenant.timeZone,
		plan: tenant.plan,
		billingCycle: tenant.billingCycle,
		trialEndsAt: tenant.trialEndsAt?.toISOString() ?? null,
		enabledModules: tenant.enabledModules as MeResponse['tenants'][number]['enabledModules'],
		featureFlags: tenant.featureFlags,
		onboardingCompleted: tenant.onboardingCompleted,
		requireTwoFactor: tenant.requireTwoFactor,
	};
}

function roleDto(role: RoleRow): MeResponse['roles'][number] {
	return {
		id: role.id,
		tenantId: role.tenantId,
		name: role.name,
		kind: role.kind,
		permissions: role.permissions as Permission[],
		template: role.template,
	};
}

function invitationDto(row: InvitationRow) {
	return {
		id: row.id,
		invitedBy: row.invitedBy,
		createdAt: row.createdAt.toISOString(),
		email: row.email,
		roleId: row.roleId,
		status: row.status,
		expiresAt: row.expiresAt.toISOString(),
	};
}

/** A new workspace starts with the label groups of its industry (`labelSuggestionsFor`), all of them its own data. */
async function addLabelSuggestions(tx: Tx, tenantId: string, industry: Industry, modules: readonly ModuleKey[]) {
	for (const [position, suggestion] of labelSuggestionsFor(industry, modules).entries()) {
		const groupId = uuid();
		await tx
			.insertInto('contact_label_groups')
			.values({
				id: groupId,
				tenantId,
				name: suggestion.name,
				multiple: suggestion.multiple,
				role: suggestion.role,
				position,
			})
			.execute();
		if (suggestion.options.length)
			await tx
				.insertInto('contact_labels')
				.values(
					suggestion.options.map((option, index) => ({
						id: uuid(),
						tenantId,
						groupId,
						name: option.name,
						color: option.color,
						position: index,
					})),
				)
				.execute();
	}
}
