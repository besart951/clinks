import { hasTwoFactor } from '../auth/two-factor-policy.ts';
import type { MeResponse } from '@clinks/contracts/account/me';
import type { Permission } from '@clinks/domain/modules';
import type { RoleRow, TenantRow, UserRow } from '@clinks/db/schema';
import { inScope } from '@clinks/db/scope';
import { unauthorized } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Services } from '../context.ts';

type Dependencies = Pick<Services, 'db'>;

export class TenantDirectory {
	readonly #services: Dependencies;

	constructor(services: Dependencies) {
		this.#services = services;
	}

	async me(claims: AccessClaims): Promise<MeResponse> {
		return inScope(this.#services.db, { tenantId: null, userId: claims.sub }, async (tx) => {
			const user = await tx.selectFrom('users').selectAll().where('id', '=', claims.sub).executeTakeFirst();
			if (!user) throw unauthorized();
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
				user: userDto(user, await hasTwoFactor(tx, claims.sub)),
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

export function tenantDto(tenant: TenantRow): MeResponse['tenants'][number] {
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
		billingExempt: tenant.billingExempt,
		billingNote: tenant.billingNote,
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
