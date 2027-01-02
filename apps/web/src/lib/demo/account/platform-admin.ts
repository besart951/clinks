import { emptyAddress } from '@clinks/domain/address';
import { newId, type TenantId, type UserId } from '@clinks/domain/ids';
import { defaultInvoiceSettings } from '@clinks/domain/invoicing';
import { administratorPermissions, userPermissions } from '@clinks/domain/permissions';
import type { Tenant } from '@clinks/domain/tenancy';
import { ApiError } from '../../data/api-error.ts';
import { stamp, type TableTransaction } from '../../data/database.ts';
import type {
	Caller,
	Member,
	PlatformBackoffice,
	PlatformCreatedTenant,
	PlatformCreateTenantInput,
	PlatformEntitlementChanges,
	PlatformProvisionedInvitation,
	TenantOverview,
} from '../../data/account.ts';
import type { InvitationRows } from './invitation-rows.ts';
import type { RoleTemplates } from './role-templates.ts';
import { memberUser } from './users.ts';

type DemoPlatformDeps = {
	db: TableTransaction;
	requireSuperAdministrator: () => void;
	requireUser: () => UserId;
	localize: Caller['localize'];
} & Pick<RoleTemplates, 'insertRole' | 'addTemplates'> &
	Pick<InvitationRows, 'insertInvitation'>;

export function demoPlatform({
	db,
	requireSuperAdministrator,
	requireUser,
	localize,
	insertRole,
	addTemplates,
	insertInvitation,
}: DemoPlatformDeps): PlatformBackoffice {
	return {
		tenants(): Promise<TenantOverview[]> {
			return db.request(() => {
				requireSuperAdministrator();
				return db.table('tenants').map((tenant) => ({
					tenant,
					members: db.table('memberships').filter((row) => row.tenantId === tenant.id && row.status === 'active')
						.length,
					contacts: db.table('parties').filter((row) => row.tenantId === tenant.id).length,
					invoices: db.table('invoices').filter((row) => row.tenantId === tenant.id).length,
				}));
			});
		},

		members(tenantId: TenantId): Promise<Member[]> {
			return db.request(() => {
				requireSuperAdministrator();
				return db
					.table('memberships')
					.filter((row) => row.tenantId === tenantId && row.status === 'active')
					.flatMap((membership) => {
						const user = db.table('users').find((row) => row.id === membership.userId);
						const role = db.table('roles').find((row) => row.id === membership.roleId && row.tenantId === tenantId);
						return user && role ? [{ membership, user: memberUser(user), role, access: null }] : [];
					});
			});
		},

		setFeatureFlag(tenantId: TenantId, flag: string, enabled: boolean): Promise<Tenant> {
			return db.request(() => {
				requireSuperAdministrator();
				const tenant = db.table('tenants').find((row) => row.id === tenantId);
				if (!tenant) throw new ApiError('not_found', localize('error.tenant_not_found'));
				const flags = new Set(tenant.featureFlags);
				if (enabled) flags.add(flag);
				else flags.delete(flag);
				const next = { ...tenant, featureFlags: [...flags], revision: tenant.revision + 1 };
				db.replace(
					'tenants',
					db.table('tenants').map((row) => (row.id === tenantId ? next : row)),
				);
				return next;
			}, ['tenants']);
		},

		updateEntitlements(tenantId: TenantId, changes: PlatformEntitlementChanges): Promise<Tenant> {
			return db.request(() => {
				requireSuperAdministrator();
				const tenant = db.table('tenants').find((row) => row.id === tenantId);
				if (!tenant) throw new ApiError('not_found', localize('error.tenant_not_found'));
				const next: Tenant = {
					...tenant,
					...(changes.billingExempt !== undefined ? { billingExempt: changes.billingExempt } : {}),
					...(changes.billingNote !== undefined ? { billingNote: changes.billingNote } : {}),
					...(changes.plan !== undefined ? { plan: changes.plan } : {}),
					...(changes.enabledModules !== undefined ? { enabledModules: [...new Set(changes.enabledModules)] } : {}),
					...(changes.trialEndsAt !== undefined ? { trialEndsAt: changes.trialEndsAt } : {}),
					...(changes.featureFlags !== undefined ? { featureFlags: [...new Set(changes.featureFlags)] } : {}),
					revision: tenant.revision + 1,
				};
				db.replace(
					'tenants',
					db.table('tenants').map((row) => (row.id === tenantId ? next : row)),
				);
				return next;
			}, ['tenants']);
		},

		createTenant(input: PlatformCreateTenantInput): Promise<PlatformCreatedTenant> {
			return db.request(() => {
				requireSuperAdministrator();
				const actorId = requireUser();
				const name = input.name.trim();
				if (!name) {
					throw new ApiError('validation', localize('error.validation'), {
						name: localize('error.ws.required'),
					});
				}
				const tenant = stamp<Tenant>({
					id: newId(),
					name,
					industry: input.industry,
					brandColor: input.brandColor ?? (input.industry === 'spitex' ? '#0f766e' : '#0f766e'),
					logoDataUrl: null,
					address: input.address ?? emptyAddress(),
					vatNumber: input.vatNumber ?? '',
					iban: '',
					qrIban: '',
					invoiceSettings: defaultInvoiceSettings,
					locale: input.locale ?? 'de-CH',
					timeZone: input.timeZone ?? 'Europe/Zurich',
					plan: input.plan,
					billingCycle: 'monthly',
					billingExempt: input.billingExempt,
					billingNote: input.billingNote,
					trialEndsAt: null,
					cancelledAt: null,
					enabledModules: [...new Set(input.enabledModules)],
					paymentMethod: null,
					featureFlags: [],
					onboardingCompleted: true,
				});
				db.table('tenants').push(tenant);
				const adminRole = insertRole(tenant.id, 'Administrator', 'administrator', administratorPermissions);
				insertRole(tenant.id, 'Benutzer', 'user', userPermissions);
				addTemplates(tenant);

				const seen = new Set<string>();
				const origin = typeof window === 'undefined' ? 'https://demo.clinks.local' : window.location.origin;
				const invitations: PlatformProvisionedInvitation[] = [];
				for (const entry of input.administrators) {
					const email = entry.email.trim().toLowerCase();
					if (!email || seen.has(email)) continue;
					seen.add(email);
					const invitation = insertInvitation(tenant.id, email, adminRole.id, actorId);
					invitations.push({
						id: invitation.id,
						email: invitation.email,
						firstName: entry.firstName.trim(),
						roleName: adminRole.name,
						expiresAt: invitation.expiresAt,
						link: `${origin}/#/invitation/${invitation.id}`,
						sent: input.sendInvitations,
					});
				}
				return { tenant, invitations };
			}, ['tenants', 'roles', 'invitations']);
		},
	};
}
