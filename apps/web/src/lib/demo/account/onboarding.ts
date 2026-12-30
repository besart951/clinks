import { emptyAddress } from '@clinks/domain/address';
import { newId, type TenantId } from '@clinks/domain/ids';
import { defaultInvoiceSettings } from '@clinks/domain/invoicing';
import { administratorPermissions, userPermissions } from '@clinks/domain/permissions';
import type { Membership, Tenant } from '@clinks/domain/tenancy';
import { ApiError } from '../../data/api-error.ts';
import type { TableTransaction } from '../../data/database.ts';
import { stamp } from '../../data/database.ts';
import { starterTableNames, type StarterRows } from '../../data/starter-data.ts';
import type { NewTenant } from '../../session/auth-gateway.ts';
import type { AccountAccess } from './access.ts';
import type { InvitationRows } from './invitation-rows.ts';
import type { RoleTemplates } from './role-templates.ts';

type Dependencies = { db: TableTransaction; starterRows: ((id: TenantId) => StarterRows) | undefined } & Pick<
	AccountAccess,
	'localize' | 'requireUser' | 'audit'
> &
	RoleTemplates &
	Pick<InvitationRows, 'insertInvitation'>;

export function demoOnboarding({
	db,
	addTemplates,
	audit,
	insertInvitation,
	insertRole,
	localize,
	requireUser,
	starterRows,
}: Dependencies) {
	return {
		completeOnboarding(input: NewTenant): Promise<Tenant> {
			return db.request(() => {
				const userId = requireUser();
				if (!input.companyName.trim()) {
					throw new ApiError('validation', localize('error.validation'), {
						companyName: localize('error.ws.required'),
					});
				}
				const tenant = stamp<Tenant>({
					id: newId(),
					name: input.companyName.trim(),
					industry: input.industry,
					brandColor: input.industry === 'spitex' ? '#7c3aed' : '#0f766e',
					logoDataUrl: null,
					address: emptyAddress(),
					vatNumber: '',
					iban: '',
					qrIban: '',
					invoiceSettings: defaultInvoiceSettings,
					locale: 'de-CH',
					timeZone: 'Europe/Zurich',
					plan: 'business',
					billingCycle: 'monthly',
					trialEndsAt: new Date(Date.now() + 14 * 86_400_000).toISOString(),
					cancelledAt: null,
					enabledModules: input.modules,
					paymentMethod: null,
					featureFlags: [],
					onboardingCompleted: true,
				});
				db.table('tenants').push(tenant);
				const administrator = insertRole(tenant.id, 'Administrator', 'administrator', administratorPermissions);
				const user = insertRole(tenant.id, 'Benutzer', 'user', userPermissions);
				addTemplates(tenant);
				db.table('memberships').push(
					stamp<Membership>({
						id: newId(),
						tenantId: tenant.id,
						userId,
						roleId: administrator.id,
						status: 'active',
						jobTitle: '',
					}),
				);
				for (const email of input.invites.map((value) => value.trim().toLowerCase()).filter(Boolean)) {
					insertInvitation(tenant.id, email, user.id, userId);
				}
				if (input.demoData && starterRows) {
					const rows = starterRows(tenant.id);
					for (const name of starterTableNames) db.table(name).push(...rows[name]);
				}
				audit(tenant.id, 'tenant.created', 'tenant', tenant.id, tenant.name, userId);
				return tenant;
			}, ['tenants', 'roles', 'memberships', 'invitations', ...starterTableNames, 'audit']);
		},
	};
}
