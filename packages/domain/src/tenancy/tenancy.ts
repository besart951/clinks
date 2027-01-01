import type { AppointmentMailSettings } from '../calendar/appointment-mail.ts';
import type { InvitationId, MembershipId, RoleId, SessionId, TenantId, UserId } from '../shared/ids.ts';
import type { InvoiceSettings } from '../finance/invoicing.ts';
import type { Industry, ModuleKey, Permission, PlanCode } from '../access/modules.ts';
import type { RecordMeta, TenantOwned, Timestamp } from '../shared/records.ts';
import type { Address } from '../shared/address.ts';

// A tenant (workspace) with its settings, the people in it, their roles, memberships, invitations and sessions.

export type Tenant = RecordMeta<TenantId> & {
	name: string;
	industry: Industry;
	brandColor: string;
	logoDataUrl: string | null;
	address: Address;
	vatNumber: string;
	iban: string;
	/** From the bank, for payments with a QR reference; '' when the workspace has none. */
	qrIban: string;
	invoiceSettings: InvoiceSettings;
	/** Confirmations and reminders for appointments; see `@clinks/domain/appointment-mail`. */
	appointmentMail?: AppointmentMailSettings;
	locale: string;
	timeZone: string;
	plan: PlanCode;
	billingCycle: 'monthly' | 'yearly';
	billingExempt?: boolean;
	billingNote?: string;
	trialEndsAt: Timestamp | null;
	cancelledAt: Timestamp | null;
	enabledModules: ModuleKey[];
	paymentMethod: { brand: string; last4: string; expires: string } | null;
	featureFlags: string[];
	onboardingCompleted: boolean;
	/** Everyone in the tenant needs two-factor sign-in. Absent in older local copies: not required. */
	requireTwoFactor?: boolean;
};

export interface NotificationPreferences {
	inApp: boolean;
	email: boolean;
	push: boolean;
	digest: 'never' | 'daily' | 'weekly';
}

export type User = RecordMeta<UserId> & {
	email: string;
	firstName: string;
	lastName: string;
	avatarColor: string;
	avatarDataUrl: string | null;
	password: string;
	emailVerified: boolean;
	twoFactorEnabled: boolean;
	locale: string;
	globalRole: 'super_administrator' | null;
	notificationPreferences: NotificationPreferences;
	/** Appended to mails the person sends from their personal sender. */
	mailSignature: string;
};

export type RoleKind = 'administrator' | 'user' | 'custom';

export type Role = TenantOwned<RoleId> & {
	name: string;
	kind: RoleKind;
	permissions: Permission[];
	/** The product template the role was made from (`spitex.care`); see @clinks/domain/products. */
	template: string | null;
};

export type Membership = TenantOwned<MembershipId> & {
	userId: UserId;
	roleId: RoleId;
	status: 'active' | 'inactive';
	jobTitle: string;
};

export type Invitation = TenantOwned<InvitationId> & {
	email: string;
	roleId: RoleId;
	status: 'pending' | 'accepted' | 'revoked';
	expiresAt: Timestamp;
	invitedBy: UserId;
};

export type BrowserSession = RecordMeta<SessionId> & {
	userId: UserId;
	device: string;
	location: string;
	lastActiveAt: Timestamp;
	/** Set when someone who manages the team signed the person out; the device must sign in again. */
	endedAt?: Timestamp;
};
