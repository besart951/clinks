import { type TenantId } from '@clinks/domain/ids';
import { type AccountOperations, type Caller } from '../../data/account.ts';
import { type WorkspaceCache } from '../../data/database.ts';
import { type StarterRows } from '../../data/starter-data.ts';
import { demoBilling } from './billing.ts';
import { demoPlatform } from './platform-admin.ts';
import { demoStorage } from './storage-settings.ts';
import { demoInvitee } from './accept-invitation.ts';
import { accountAccess } from './access.ts';
import { demoAuthentication } from './authentication.ts';
import { invitationRows } from './invitation-rows.ts';
import { demoInvitations } from './invitations.ts';
import { membershipPolicy } from './membership-policy.ts';
import { demoOnboarding } from './onboarding.ts';
import { demoProfile } from './profile.ts';
import { roleTemplates } from './role-templates.ts';
import { demoRoles } from './roles.ts';
import { demoSecurity } from './security.ts';
import { demoTeam } from './team.ts';
import { demoTenants } from './tenants.ts';
import { userRows } from './users.ts';

/** What only the demo signs people up with: its one password and the starter data of a new tenant. */
export interface DemoAccountSeed {
	password: string;
	starterRows: (tenantId: TenantId) => StarterRows;
}

/** Wire the demo once. Each operation resolves its caller only when it runs. */
export function demoAccount(
	db: Pick<WorkspaceCache, 'table' | 'request' | 'replace' | 'export' | 'recipient'>,
	caller: Caller,
	seed?: DemoAccountSeed,
) {
	const access = accountAccess(db, caller);
	const { localize, authorize, audit } = access;
	const users = userRows(db, localize);
	const roles = roleTemplates(db);
	const policy = membershipPolicy(db, caller);
	const invitations = invitationRows(db, access.authError);
	const deps = { db, ...access };
	const { mutateTenant, ...tenants } = demoTenants({ ...deps, ...roles, findUser: users.findUser });
	return {
		...demoAuthentication({ ...deps, ...users }),
		...demoSecurity({ ...deps, patchUser: users.patchUser }),
		...demoProfile({
			...deps,
			patchUser: users.patchUser,
			protectFinalAdministrator: policy.protectFinalAdministrator,
		}),
		...demoTeam({ ...deps, ...policy, caller }),
		...demoRoles({ ...deps, assertManageable: policy.assertManageable, insertRole: roles.insertRole }),
		...demoOnboarding({ ...deps, ...roles, ...invitations, starterRows: seed?.starterRows }),
		...demoInvitations({ ...deps, ...policy, ...invitations }),
		...demoInvitee({
			...deps,
			recipient: db.recipient,
			...users,
			...policy,
			...invitations,
			password: seed?.password ?? '',
		}),
		...tenants,
		billing: demoBilling({
			db,
			localize,
			authorize: () => authorize('billing.manage'),
			mutateTenant: (action, changes) => mutateTenant('billing.manage', action, changes),
		}),
		platform: demoPlatform({
			db,
			requireSuperAdministrator: access.requireSuperAdministrator,
			requireUser: access.requireUser,
			localize,
			insertRole: roles.insertRole,
			addTemplates: roles.addTemplates,
			insertInvitation: invitations.insertInvitation,
		}),
		...demoStorage({
			db,
			localize,
			authorize: () => authorize('settings.manage'),
			changed: (id, name) => audit(id, 'tenant.storage_changed', 'tenant', id, name),
		}),
	} satisfies AccountOperations;
}
export type DemoSignIn = ReturnType<typeof demoAuthentication> &
	ReturnType<typeof demoOnboarding> &
	ReturnType<typeof demoInvitee>;
