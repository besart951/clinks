import { membershipRole } from '@clinks/domain/permissions';
import type { InvitationId, MembershipId, RoleId, SessionId, TenantId, UserId } from '@clinks/domain/ids';
import type { StorageCheck, StorageSettingsInput, StorageSettingsView } from '@clinks/domain/storage';
import type { Permission, PlanCode } from '@clinks/domain/modules';
import type { Rappen } from '@clinks/domain/records';
import type {
	BrowserSession,
	Invitation,
	Membership,
	NotificationPreferences,
	Role,
	Tenant,
	User,
} from '@clinks/domain/tenancy';
import type { WorkspaceCache } from './database.ts';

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

export function roleFor(
	db: Pick<WorkspaceCache, 'table'>,
	userId: UserId | null,
	tenantId: TenantId | null,
): Role | null {
	if (!userId || !tenantId) return null;
	const membership = db
		.table('memberships')
		.find((row) => row.userId === userId && row.tenantId === tenantId && row.status === 'active');
	return membershipRole(db.table('roles'), membership);
}

/** The signed-in person with the workspaces they belong to. */
export interface AccountSnapshot {
	user: User;
	memberships: Membership[];
	tenants: Tenant[];
	roles: Role[];
}

export interface ProfileChanges {
	firstName?: string;
	lastName?: string;
	email?: string;
	locale?: string;
	avatarDataUrl?: string | null;
	notificationPreferences?: NotificationPreferences;
	mailSignature?: string;
}

export type TenantChanges = Partial<Omit<Tenant, 'id' | 'revision' | 'createdAt' | 'updatedAt'>>;

export interface RoleInput {
	id: RoleId | null;
	name: string;
	permissions: Permission[];
}

/** Plan, card and invoices handled inside the app. */
export interface InAppBilling {
	changePlan(plan: PlanCode, cycle: BillingSelection['cycle']): Promise<Tenant>;
	cancelSubscription(): Promise<Tenant>;
	resumeSubscription(): Promise<Tenant>;
	updatePaymentMethod(card: { number: string; expires: string }): Promise<Tenant>;
	history(): Promise<PlatformInvoice[]>;
}

/**
 * Where a workspace changes its plan: on the payment provider's pages (the app only opens them) or in the app
 * itself. A backend has exactly one of the two, so a screen cannot offer what nothing carries out.
 */
export type Billing =
	| { kind: 'hosted'; link(selection?: BillingSelection): Promise<{ url: string }> }
	| ({ kind: 'in_app' } & InAppBilling);

export interface PlatformEntitlementChanges {
	billingExempt?: boolean;
	billingNote?: string;
	plan?: PlanCode;
	enabledModules?: Tenant['enabledModules'];
	trialEndsAt?: string | null;
	featureFlags?: string[];
}

export interface PlatformCreateTenantInput {
	name: string;
	industry: Tenant['industry'];
	plan: PlanCode;
	enabledModules: Tenant['enabledModules'];
	billingExempt: boolean;
	billingNote: string;
	brandColor?: string;
	locale?: 'de-CH' | 'en-US';
	timeZone?: 'Europe/Zurich' | 'Europe/Berlin' | 'Europe/Vienna';
	address?: Tenant['address'];
	vatNumber?: string;
	administrators: { email: string; firstName: string }[];
	sendInvitations: boolean;
	welcomeMessage: string;
}

export interface PlatformProvisionedInvitation {
	id: string;
	email: string;
	firstName: string;
	roleName: string;
	expiresAt: string;
	link: string;
	sent: boolean;
}

export interface PlatformCreatedTenant {
	tenant: Tenant;
	invitations: PlatformProvisionedInvitation[];
}

/** The platform backoffice of a super administrator: every workspace, its entitlements and feature flags. */
export interface PlatformBackoffice {
	tenants(): Promise<TenantOverview[]>;
	members?(tenantId: TenantId): Promise<Member[]>;
	setFeatureFlag(tenantId: TenantId, flag: string, enabled: boolean): Promise<Tenant>;
	updateEntitlements(tenantId: TenantId, changes: PlatformEntitlementChanges): Promise<Tenant>;
	createTenant(input: PlatformCreateTenantInput): Promise<PlatformCreatedTenant>;
}

export interface StorageOperations {
	storageSettings(): Promise<StorageSettingsView | null>;
	saveStorageSettings(input: StorageSettingsInput): Promise<StorageSettingsView | null>;
	testStorageConnection(): Promise<StorageCheck>;
}

export interface ProfileOperations {
	readonly emailEditable: boolean;
	snapshotFor(userId: UserId): Promise<AccountSnapshot>;
	updateProfile(changes: ProfileChanges): Promise<User>;
	/** Deletes the signed-in account; `null` where that is requested from support instead. */
	readonly deleteAccount: ((password: string) => Promise<void>) | null;
}

export interface SecurityOperations {
	changePassword(current: string, next: string): Promise<void>;
	startTwoFactor(): Promise<{ secret: string }>;
	/** Resolves with the recovery codes when two-factor sign-in was just switched on. */
	setTwoFactor(change: TwoFactorChange): Promise<string[]>;
	sessions(): Promise<BrowserSession[]>;
	revokeSession(id: SessionId): Promise<void>;
}

export interface TeamOperations {
	members(): Promise<{ members: Member[]; invitations: Invitation[]; roles: Role[] }>;
	changeMember(id: MembershipId, changes: MemberChanges): Promise<Membership>;
	signOutMember(id: MembershipId): Promise<void>;
}

export interface InvitationOperations {
	invite(email: string, roleId: RoleId): Promise<Invitation>;
	resendInvitation(id: InvitationId): Promise<void>;
	revokeInvitation(id: InvitationId): Promise<void>;
}

export interface RoleOperations {
	saveRole(role: RoleInput): Promise<Role>;
	resetRole(id: RoleId): Promise<Role>;
	deleteRole(id: RoleId): Promise<void>;
}

export interface TenantOperations {
	updateTenant(changes: TenantChanges): Promise<Tenant>;
	exportTenantData(): Promise<{ [table: string]: unknown[] }>;
}

/**
 * What the app asks of the account API once someone is signed in. The demo answers it in the browser,
 * `remoteAccount` with the server. What a backend cannot do is `null` here instead of a method that pretends.
 */
export interface AccountOperations
	extends
		StorageOperations,
		ProfileOperations,
		SecurityOperations,
		TeamOperations,
		InvitationOperations,
		RoleOperations,
		TenantOperations {
	readonly billing: Billing;
	/** `null` where the backend has no backoffice. */
	readonly platform: PlatformBackoffice | null;
}
