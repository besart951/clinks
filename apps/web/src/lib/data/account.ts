import type { TenantId, UserId, RoleId } from '@clinks/domain/ids';
import type { Membership, PlanCode, Rappen, Role, Tenant, User } from '@clinks/domain/types';
import type { WorkspaceCache } from './database.ts';
import type { AccountApi } from './account-api.ts';

export interface Caller {
	userId(): UserId | null;
	tenantId(): TenantId | null;
	localize(key: string): string;
}

export interface Member {
	membership: Membership;
	user: Pick<User, 'id' | 'email' | 'firstName' | 'lastName' | 'avatarColor' | 'avatarDataUrl'>;
	role: Role;
	/** Last sign-in and signed-in devices; only for those who manage the team. */
	access: MemberAccess | null;
}

export interface MemberAccess {
	lastActiveAt: string | null;
	devices: number;
}

export interface MemberChanges {
	roleId?: RoleId;
	status?: 'active' | 'inactive';
	jobTitle?: string;
	/** With `status: 'inactive'`: future Spitex visits go back to the open visits. */
	releaseVisits?: boolean;
}

export interface BillingSelection {
	plan: PlanCode;
	cycle: 'monthly' | 'yearly';
}

export interface TwoFactorChange {
	enabled: boolean;
	code: string;
	password: string;
}

export interface PlatformInvoice {
	number: string;
	date: string;
	amount: Rappen;
	status: 'paid' | 'open';
}

export interface TenantOverview {
	tenant: Tenant;
	members: number;
	contacts: number;
	invoices: number;
}

export function roleFor(db: WorkspaceCache, userId: UserId | null, tenantId: TenantId | null): Role | null {
	if (!userId || !tenantId) return null;
	const membership = db
		.table('memberships')
		.find((row) => row.userId === userId && row.tenantId === tenantId && row.status === 'active');
	return membership ? (db.table('roles').find((role) => role.id === membership.roleId) ?? null) : null;
}

type DemoSignIn =
	| 'signIn'
	| 'verifyTwoFactor'
	| 'signUp'
	| 'verifyEmail'
	| 'requestPasswordReset'
	| 'resetPassword'
	| 'completeOnboarding'
	| 'invitationDetails'
	| 'acceptInvitation';

/**
 * What the app asks of the account API once someone is signed in. The demo answers it from the browser,
 * `RemoteAccountApi` with the server.
 */
export type AccountOperations = Omit<Pick<AccountApi, keyof AccountApi>, DemoSignIn>;
