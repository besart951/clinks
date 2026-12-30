import type { InvitationDetails } from '@clinks/contracts/account/invitations';
import type { TenantId, UserId } from '@clinks/domain/ids';
import type { Industry, ModuleKey } from '@clinks/domain/modules';
import type { User } from '@clinks/domain/tenancy';
import type { StarterRows } from '../data/starter-data.ts';

export type SignInStep =
	{ status: 'authenticated'; userId: UserId } | { status: 'two_factor' } | { status: 'verify_email' };

/** What the session remembered across a reload. */
export interface StoredSession {
	userId: UserId;
	tenantId: TenantId | null;
	impersonatorId: UserId | null;
	verified: boolean;
}

export interface NewTenant {
	companyName: string;
	industry: Industry;
	modules: ModuleKey[];
	invites: string[];
	demoData: boolean;
}

/** Voluntary sign-out checks the queue before dropping tokens or clearing storage.
 * Revocation must also work when local storage is unavailable. */
export type SignOutBlock = { pending: number } | { unavailable: true };

export interface SessionGateway {
	/** True when sign-in goes through the real API (no demo codes). */
	readonly remote: boolean;
	readonly matchNumber?: string | null;
	pollPhone?(): Promise<UserId | 'pending' | 'denied'>;
	cancelPhone?(): void;
	refreshAccount?(): Promise<void>;
	/** The account behind a stored session after a reload; null when it is gone. Throws when offline. */
	resume(stored: StoredSession | null): Promise<{ userId: UserId; verified: boolean } | null>;
	signIn(email: string, password: string): Promise<SignInStep>;
	/** A cancelled challenge never returns an account. */
	confirmTwoFactor(code: string): Promise<UserId | null>;
	/**
	 * Starts a sign-up; the address is confirmed with `verifyEmail`. The mock returns the new user so the
	 * pending sign-up survives a reload; the API keeps unverified accounts to itself and returns null.
	 */
	signUp(input: { firstName: string; lastName: string; email: string; password: string }): Promise<User | null>;
	/** Null when the address was confirmed but the enrolled second factor requires a fresh sign-in. */
	verifyEmail(code: string, pendingUserId: UserId | null): Promise<UserId | null>;
	resendVerification(): Promise<void>;
	switchTenant(tenantId: TenantId): Promise<void>;
	signOut(discardUpTo?: number): Promise<void | SignOutBlock>;
}
export interface PasswordRecovery {
	requestPasswordReset(email: string): Promise<void>;
	/** `token` is the code from the demo screen or the token from the link in the mail. */
	resetPassword(input: { email: string; token: string; password: string }): Promise<void>;
}
export interface TenantRegistration {
	/** Onboarding: creates the tenant, invites the team and, if asked, fills it with demo data. */
	createTenant(input: NewTenant, starterRows: (tenantId: TenantId) => Promise<StarterRows>): Promise<TenantId>;
	invitationDetails(token: string): Promise<InvitationDetails>;
	/** Returns the tenant and, for a new account, the user it is now signed in as. */
	acceptInvitation(
		token: string,
		input: { firstName: string; lastName: string; password?: string },
	): Promise<{ tenantId: TenantId; signedInAs: UserId | null }>;
}

/**
 * Who is signed in and how they got there. The mock gateway checks credentials against the in-browser
 * database (the prototype and the e2e tests); the remote gateway signs in against the CLinks API.
 * Either way the session then reads the account from the local database.
 */
export interface AuthGateway extends SessionGateway, PasswordRecovery, TenantRegistration {}
