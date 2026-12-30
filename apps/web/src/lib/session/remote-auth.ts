import type { InvitationDetails } from '@clinks/contracts/account/invitations';
import type { SessionResponse, SignInResponse } from '@clinks/contracts/account/sign-in';
import type { TenantId, UserId } from '@clinks/domain/ids';
import { ApiError } from '../data/api-error.ts';
import type { ApiRequests, RecipientRequests, SessionTokens } from '../data/http.ts';
import { type StarterRows } from '../data/starter-data.ts';
import type { Preferences } from '../platform/types.ts';
import type { AuthGateway, NewTenant, SignInStep, StoredSession } from './auth-gateway.ts';
import { LoginChallenge } from './login-challenge.ts';
import type { RemoteTenantSession } from './tenant-session.ts';

type IdentityClient = ApiRequests & { readonly recipient: RecipientRequests } & Pick<
		SessionTokens,
		'refresh' | 'adopt' | 'forget'
	>;
type Tenants = Pick<
	RemoteTenantSession,
	'clear' | 'signOut' | 'remember' | 'loadAccount' | 'switchTenant' | 'createTenant'
>;

/**
 * Sign-in against the CLinks API. After each sign-in the account (user, tenants, roles, memberships) is
 * copied into the local database, for the account settings and the session snapshot.
 */
export class RemoteAuthGateway implements AuthGateway {
	readonly remote = true;

	readonly #client: IdentityClient;
	readonly #tenants: Tenants;
	readonly #preferences: Preferences;
	readonly #challenge: LoginChallenge;
	#verificationId: string | null = null;

	constructor(client: IdentityClient, tenants: Tenants, preferences: Preferences) {
		this.#client = client;
		this.#challenge = new LoginChallenge(client, () => this.#endSession());
		this.#tenants = tenants;
		this.#preferences = preferences;
	}
	async resume(stored: StoredSession | null = null) {
		this.#tenants.remember(stored);
		if (this.#preferences.read('clinks.signedOut', false)) return null;
		if (!(await this.#client.refresh())) {
			await this.#tenants.clear();
			return null;
		}
		return { userId: await this.#mirror(), verified: true };
	}

	get matchNumber() {
		return this.#challenge.number;
	}
	cancelPhone() {
		this.#challenge.cancel();
	}
	async pollPhone() {
		const result = await this.#challenge.poll();
		return typeof result === 'string' ? result : this.#adopt(result);
	}

	async refreshAccount() {
		await this.#tenants.loadAccount();
	}

	async signIn(email: string, password: string): Promise<SignInStep> {
		this.cancelPhone();
		const result = await this.#client.request<SignInResponse>('POST', '/auth/sign-in', { email, password });
		if (result.status === 'two_factor') this.#challenge.begin(result);
		if (result.status === 'verify_email') this.#verificationId = result.verificationId;
		if (result.status !== 'authenticated') return { status: result.status };
		return { status: 'authenticated', userId: await this.#adopt(result.session) };
	}

	async confirmTwoFactor(code: string) {
		const result = await this.#challenge.confirm(code);
		return result ? this.#adopt(result) : null;
	}

	async signUp(input: { firstName: string; lastName: string; email: string; password: string }) {
		this.#verificationId = (
			await this.#client.request<{ verificationId: string }>('POST', '/auth/sign-up', input)
		).verificationId;
		return null;
	}

	async verifyEmail(code: string): Promise<UserId | null> {
		let session: SessionResponse;
		try {
			session = await this.#client.request<SessionResponse>('POST', '/auth/verify-email', {
				verificationId: this.#verificationId,
				code,
			});
		} catch (error) {
			if (!(error instanceof ApiError) || error.serverCode !== 'error.verified_sign_in_required') throw error;
			this.#verificationId = null;
			return null;
		}
		this.#verificationId = null;
		return this.#adopt(session);
	}

	async resendVerification() {
		const result = await this.#client.request<{ verificationId: string }>('POST', '/auth/verify-email/resend', {
			verificationId: this.#verificationId,
		});
		this.#verificationId = result.verificationId;
	}

	switchTenant(tenantId: TenantId) {
		return this.#tenants.switchTenant(tenantId);
	}
	createTenant(input: NewTenant, starterRows: (id: TenantId) => Promise<StarterRows>) {
		return this.#tenants.createTenant(input, starterRows);
	}
	async #endSession() {
		this.#preferences.write('clinks.signedOut', true);
		await this.#client.request('POST', '/auth/sign-out', {}).catch(() => undefined);
		this.#client.forget();

		this.cancelPhone();
		this.#verificationId = null;
	}
	signOut(discardUpTo?: number) {
		return this.#tenants.signOut(() => this.#endSession(), discardUpTo);
	}

	requestPasswordReset(email: string) {
		return this.#client.request<void>('POST', '/auth/password-reset/request', { email });
	}

	resetPassword(input: { token: string; password: string }) {
		return this.#client.request<void>('POST', '/auth/password-reset', { token: input.token, password: input.password });
	}

	invitationDetails(token: string) {
		return this.#client.recipient.request<InvitationDetails>('GET', `/invitations/${encodeURIComponent(token)}`);
	}

	async acceptInvitation(token: string, input: { firstName: string; lastName: string; password?: string }) {
		const result = await this.#client.request<{ tenantId: TenantId; session?: SessionResponse }>(
			'POST',
			`/invitations/${encodeURIComponent(token)}/accept`,
			input,
		);
		if (result.session) return { tenantId: result.tenantId, signedInAs: await this.#adopt(result.session) };
		await this.#tenants.loadAccount();
		return { tenantId: result.tenantId, signedInAs: null };
	}

	async #adopt(session: SessionResponse): Promise<UserId> {
		this.#preferences.remove('clinks.signedOut');
		this.#client.adopt(session);
		return this.#mirror();
	}

	async #mirror(): Promise<UserId> {
		return (await this.#tenants.loadAccount()).user.id as UserId;
	}
}
