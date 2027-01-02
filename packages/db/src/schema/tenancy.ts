import type { AppointmentMailSettings } from '@clinks/domain/appointment-mail';
import type { InvoiceSettings } from '@clinks/domain/invoicing';
import type { Generated, Insertable, Selectable, Updateable } from 'kysely';
import type { Defaulted, Timestamp } from './columns.ts';

export interface TenantTable {
	documentQuotaBytes: Defaulted<string>;
	logoDataUrl: string | null;
	address: Defaulted<{ street: string; houseNumber: string; zip: string; city: string }>;
	vatNumber: Defaulted<string>;
	iban: Defaulted<string>;
	qrIban: Defaulted<string>;
	invoiceSettings: Defaulted<InvoiceSettings>;
	appointmentMail: Defaulted<AppointmentMailSettings>;
	id: string;
	name: string;
	industry: 'physio' | 'spitex' | 'services';
	brandColor: Defaulted<string>;
	locale: Defaulted<string>;
	timeZone: Defaulted<string>;
	plan: Defaulted<string>;
	billingCycle: Defaulted<'monthly' | 'yearly'>;
	billingExempt: Defaulted<boolean>;
	billingNote: Defaulted<string>;
	trialEndsAt: Date | null;
	enabledModules: Defaulted<string[]>;
	featureFlags: Defaulted<string[]>;
	onboardingCompleted: Defaulted<boolean>;
	requireTwoFactor: Defaulted<boolean>;
	revision: Generated<number>;
	createdAt: Timestamp;
	updatedAt: Timestamp;
}

export interface UserTable {
	avatarDataUrl: string | null;
	notificationPreferences: Defaulted<{
		inApp: boolean;
		email: boolean;
		push: boolean;
		digest: 'never' | 'daily' | 'weekly';
	}>;
	id: string;
	email: string;
	firstName: Defaulted<string>;
	lastName: Defaulted<string>;
	mailSignature: Defaulted<string>;
	avatarColor: Defaulted<string>;
	locale: Defaulted<string>;
	globalRole: 'super_administrator' | null;
	emailVerifiedAt: Date | null;
	revision: Generated<number>;
	createdAt: Timestamp;
	updatedAt: Timestamp;
}

export interface RoleTable {
	id: string;
	tenantId: string;
	name: string;
	kind: 'administrator' | 'user' | 'custom';
	permissions: Defaulted<string[]>;
	/** The product template the role was made from (`spitex.care`), if any. */
	template: Defaulted<string | null>;
	revision: Generated<number>;
	createdAt: Timestamp;
	updatedAt: Timestamp;
}

export interface MembershipTable {
	platformAccess: Defaulted<boolean>;
	id: string;
	tenantId: string;
	userId: string;
	roleId: string;
	status: Defaulted<'active' | 'inactive'>;
	jobTitle: Defaulted<string>;
	revision: Generated<number>;
	createdAt: Timestamp;
	updatedAt: Timestamp;
}

export interface InvitationTable {
	id: string;
	tenantId: string;
	email: string;
	roleId: string;
	status: Defaulted<'pending' | 'accepted' | 'revoked'>;
	expiresAt: Date;
	invitedBy: string;
	revision: Generated<number>;
	createdAt: Timestamp;
	updatedAt: Timestamp;
}

export type TenantRow = Selectable<TenantTable>;
export type UserRow = Selectable<UserTable>;
export type RoleRow = Selectable<RoleTable>;
export type MembershipRow = Selectable<MembershipTable>;
export type InvitationRow = Selectable<InvitationTable>;
export type NewTenant = Insertable<TenantTable>;
export type NewUser = Insertable<UserTable>;
export type UserUpdate = Updateable<UserTable>;

export interface TenancyTables {
	syncAccess: { id: string; tenantId: string; userId: string; readPermissions: string[] };
	billingAccounts: { tenantId: string; customerId: string; status: Defaulted<string> };
	billingEvents: { id: string; tenantId: string; createdAt: Timestamp };
	tenants: TenantTable;
	users: UserTable;
	roles: RoleTable;
	memberships: MembershipTable;
	invitations: InvitationTable;
}
