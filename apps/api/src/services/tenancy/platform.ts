import type {
	PlatformCreatedTenant,
	PlatformCreateTenantRequest,
	PlatformTenantEntitlementsUpdate,
	PlatformTenantOverview,
	TenantDto,
} from '@clinks/contracts/account/tenant';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import { asTenantSystem, inScope, type Tx } from '@clinks/db/scope';
import type { ModuleKey } from '@clinks/domain/modules';
import { administratorPermissions, userPermissions } from '@clinks/domain/permissions';
import { sql } from 'kysely';
import { uuid } from '../../crypto.ts';
import { ApiError, forbidden } from '../../errors.ts';
import { translate } from '../../i18n.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services, WithConfig } from '../context.ts';
import { tenantDto } from './directory.ts';
import { type InvitationDelivery, invitationSender, issueInvitation } from './invitation-delivery.ts';
import { createPending } from './invitation-writes.ts';
import { addLabelSuggestions } from './onboarding.ts';
import { addRoleTemplates } from './role-templates.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'mailer'> & WithConfig<'WEB_ORIGIN'>;

interface CountRow {
	tenantId: string;
	members: number;
	contacts: number;
	invoices: number;
}

async function requireSuperAdministrator(tx: Tx, userId: string): Promise<void> {
	const user = await tx.selectFrom('users').select('globalRole').where('id', '=', userId).executeTakeFirst();
	if (user?.globalRole !== 'super_administrator') throw forbidden();
}

function uniqueAdmins(input: PlatformCreateTenantRequest['administrators']) {
	const seen = new Set<string>();
	const result: { email: string; firstName: string }[] = [];
	for (const admin of input ?? []) {
		const email = admin.email.trim().toLowerCase();
		if (!email || seen.has(email)) continue;
		seen.add(email);
		result.push({ email, firstName: (admin.firstName ?? '').trim() });
	}
	return result;
}

/** Platform backoffice for super administrators: tenant metadata, usage counts, entitlements and provisioning. */
export class PlatformTenants {
	readonly #services: Dependencies;

	constructor(services: Dependencies) {
		this.#services = services;
	}

	list(claims: AccessClaims): Promise<PlatformTenantOverview[]> {
		return inScope(this.#services.db, { tenantId: null, userId: claims.sub }, async (tx) => {
			await requireSuperAdministrator(tx, claims.sub);
			const tenants = await tx.selectFrom('tenants').selectAll().orderBy('createdAt').execute();
			const countsResult = await sql<CountRow>`SELECT * FROM public.platform_tenant_counts()`.execute(tx);
			const counts = new Map(countsResult.rows.map((row) => [row.tenantId, row]));
			return tenants.map((tenant) => {
				const stat = counts.get(tenant.id);
				return {
					tenant: tenantDto(tenant),
					members: stat?.members ?? 0,
					contacts: stat?.contacts ?? 0,
					invoices: stat?.invoices ?? 0,
				};
			});
		});
	}

	async create(
		claims: AccessClaims,
		input: PlatformCreateTenantRequest,
		caller: Caller | null = null,
	): Promise<PlatformCreatedTenant> {
		await inScope(this.#services.db, { tenantId: null, userId: claims.sub }, async (tx) => {
			await requireSuperAdministrator(tx, claims.sub);
		});

		const tenantId = uuid();
		const now = this.#services.now();
		const locale: 'de-CH' | 'en-US' = input.locale ?? 'de-CH';
		const enabledModules = [...new Set(input.enabledModules)] as ModuleKey[];
		const featureFlags = [...new Set(input.featureFlags ?? [])];
		const administrators = uniqueAdmins(input.administrators);
		const sendInvitations = input.sendInvitations !== false;
		const welcomeMessage = input.welcomeMessage?.trim() || undefined;

		const { tenant, deliveries } = await inScope(this.#services.db, { tenantId, userId: claims.sub }, async (tx) => {
			await requireSuperAdministrator(tx, claims.sub);
			const created = await tx
				.insertInto('tenants')
				.values({
					id: tenantId,
					name: input.name,
					industry: input.industry,
					plan: input.plan ?? 'business',
					enabledModules,
					billingExempt: input.billingExempt ?? false,
					billingNote: input.billingNote ?? '',
					trialEndsAt: input.trialEndsAt ? new Date(input.trialEndsAt) : null,
					featureFlags,
					brandColor: input.brandColor ?? '#0f766e',
					locale,
					timeZone: input.timeZone ?? 'Europe/Zurich',
					...(input.address
						? {
								address: {
									street: input.address.street,
									houseNumber: input.address.houseNumber ?? '',
									zip: input.address.zip,
									city: input.address.city,
								},
							}
						: {}),
					vatNumber: input.vatNumber ?? '',
					onboardingCompleted: true,
				})
				.returningAll()
				.executeTakeFirstOrThrow();

			const administratorRoleId = uuid();
			const administratorRoleName = translate(locale, 'ui.ws.roles.default_administrator');
			await tx
				.insertInto('roles')
				.values([
					{
						id: administratorRoleId,
						tenantId,
						name: administratorRoleName,
						kind: 'administrator',
						permissions: [...administratorPermissions],
					},
					{
						id: uuid(),
						tenantId,
						name: translate(locale, 'ui.ws.roles.default_user'),
						kind: 'user',
						permissions: [...userPermissions],
					},
				])
				.execute();

			await addRoleTemplates(tx, tenantId);
			await asTenantSystem(tx, { tenantId, userId: claims.sub }, () =>
				addLabelSuggestions(tx, tenantId, input.industry, enabledModules),
			);

			const issued: {
				id: string;
				email: string;
				firstName: string;
				roleName: string;
				expiresAt: Date;
				link: string;
				delivery: InvitationDelivery;
			}[] = [];

			for (const admin of administrators) {
				const invitation = await createPending(
					tx,
					tenantId,
					claims.sub,
					{ email: admin.email, roleId: administratorRoleId },
					now,
				);
				const delivery = await issueInvitation(tx, invitation, administratorRoleName, now);
				issued.push({
					id: invitation.id,
					email: admin.email,
					firstName: admin.firstName,
					roleName: administratorRoleName,
					expiresAt: invitation.expiresAt,
					link: webLink(this.#services.config.WEB_ORIGIN, publicRoutes.invitation(delivery.token)),
					delivery: {
						...delivery,
						firstName: admin.firstName || undefined,
						description: welcomeMessage,
					},
				});
				await audit(tx, { action: 'invitation.created', actorId: claims.sub, tenantId, target: invitation.id }, caller);
			}

			await audit(
				tx,
				{
					tenantId,
					actorId: claims.sub,
					action: 'platform.tenant_created',
					target: tenantId,
					meta: {
						billingExempt: created.billingExempt,
						plan: created.plan,
						invitedAdmins: issued.length,
					},
				},
				caller,
			);

			return { tenant: created, deliveries: issued };
		});

		if (sendInvitations && deliveries.length > 0) {
			const send = invitationSender(this.#services);
			for (const item of deliveries) {
				await send(item.delivery, locale);
			}
		}

		return {
			tenant: tenantDto(tenant),
			invitations: deliveries.map((item) => ({
				id: item.id,
				email: item.email,
				firstName: item.firstName,
				roleName: item.roleName,
				expiresAt: item.expiresAt.toISOString(),
				link: item.link,
				sent: sendInvitations,
			})),
		};
	}

	async updateEntitlements(
		claims: AccessClaims,
		tenantId: string,
		input: PlatformTenantEntitlementsUpdate,
		caller: Caller | null = null,
	): Promise<TenantDto> {
		await inScope(this.#services.db, { tenantId: null, userId: claims.sub }, async (tx) => {
			await requireSuperAdministrator(tx, claims.sub);
		});
		return inScope(this.#services.db, { tenantId, userId: claims.sub }, async (tx) => {
			await requireSuperAdministrator(tx, claims.sub);
			const current = await tx
				.selectFrom('tenants')
				.selectAll()
				.where('id', '=', tenantId)
				.forUpdate()
				.executeTakeFirst();
			if (!current) throw new ApiError(404, 'error.tenant_not_found');

			const patch: {
				billingExempt?: boolean;
				billingNote?: string;
				plan?: string;
				enabledModules?: string[];
				trialEndsAt?: Date | null;
				featureFlags?: string[];
			} = {};
			if (input.billingExempt !== undefined) patch.billingExempt = input.billingExempt;
			if (input.billingNote !== undefined) patch.billingNote = input.billingNote;
			if (input.plan !== undefined) patch.plan = input.plan;
			if (input.enabledModules !== undefined) patch.enabledModules = [...new Set(input.enabledModules)];
			if (input.trialEndsAt !== undefined) patch.trialEndsAt = input.trialEndsAt ? new Date(input.trialEndsAt) : null;
			if (input.featureFlags !== undefined) patch.featureFlags = [...new Set(input.featureFlags)];

			const updated = await tx
				.updateTable('tenants')
				.set((eb) => ({
					...patch,
					revision: eb('revision', '+', 1),
					updatedAt: this.#services.now(),
				}))
				.where('id', '=', tenantId)
				.returningAll()
				.executeTakeFirstOrThrow();

			if (input.plan !== undefined || input.enabledModules !== undefined) {
				await addRoleTemplates(tx, tenantId);
			}
			await audit(
				tx,
				{
					tenantId,
					actorId: claims.sub,
					action: 'platform.tenant_entitlements_updated',
					target: tenantId,
					meta: {
						billingExempt: updated.billingExempt,
						plan: updated.plan,
					},
				},
				caller,
			);
			return tenantDto(updated);
		});
	}
}
