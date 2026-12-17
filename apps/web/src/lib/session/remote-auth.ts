import type { MessageInput, TeamMessage, PhoneStatus } from '@clinks/contracts/auth';
import type { Preferences } from '../platform/types.ts';
import type { InvitationDetails, MeResponse, SessionResponse, SignInResponse } from '@clinks/contracts/auth';
import type { MembershipId, RoleId, TenantId, UserId } from '@clinks/domain/ids';
import type { Permission, PlanCode } from '@clinks/domain/modules';
import type { Membership, Role, Tenant, User } from '@clinks/domain/tenancy';
import { roleFor } from '../data/account.ts';
import { importWorkspace } from '../data/import-workspace.ts';
import type { ApiClient } from '../data/api-client.ts';
import { type WorkspaceCache, type Snapshot } from '../data/database.ts';
import { ApiError } from '../data/api-error.ts';
import { starterTableNames, type StarterRows } from '../data/starter-data.ts';
import type { SyncedTableName } from '@clinks/sync-schema/tables';
import type { SyncEngine } from '../sync/sync-engine.svelte.ts';
import type { AuthGateway, NewTenant, SignInStep, StoredSession } from './auth-gateway.ts';

/** Where each table of the starter set is synced. */
const starterSyncTables = {
	parties: 'parties',
	partyPeople: 'party_people',
	partyContactPoints: 'party_contact_points',
	partyAddresses: 'party_addresses',
	appointments: 'appointments',
	tasks: 'tasks',
} as const satisfies Record<(typeof starterTableNames)[number], SyncedTableName>;

/**
 * Sign-in against the CLinks API. After each sign-in the account (user, tenants, roles, memberships) is
 * copied into the local database, for the account settings and the session snapshot.
 */
export class RemoteAuthGateway implements AuthGateway {
	readonly remote = true;
	messages(input?: MessageInput | { readId: string }, beforeId?: string) {
		const path = beforeId ? '/team/messages?' + new URLSearchParams({ beforeId }) : '/team/messages';
		return this.#client.request<TeamMessage[]>(
			input ? 'POST' : 'GET',
			input && 'readId' in input ? '/team/messages/read' : path,
			input,
		);
	}
	readonly #client: ApiClient;
	#localTenant: TenantId | null = null;
	readonly #db: WorkspaceCache;
	readonly #sync: SyncEngine;
	readonly #legacy: () => WorkspaceCache;
	readonly #preferences: Preferences;
	#userId: UserId | null = null;
	#challengeId: string | null = null;
	#verificationId: string | null = null;

	constructor(
		client: ApiClient,
		db: WorkspaceCache,
		sync: SyncEngine,
		legacy: () => WorkspaceCache,
		preferences: Preferences,
	) {
		this.#preferences = preferences;
		this.#legacy = legacy;
		this.#client = client;
		this.#db = db;
		this.#sync = sync;
	}

	async resume(stored: StoredSession | null = null) {
		// A cached offline workspace still owns its SQLite queue after a page reload.
		if (stored) this.#localTenant ??= stored.tenantId;
		if (this.#preferences.read('clinks.signedOut', false)) return null;
		if (!(await this.#client.refresh())) {
			if (this.#db.table('users').length) await this.#clearSync();
			this.#db.clear();
			return null;
		}
		return { userId: await this.#mirror(), verified: true };
	}

	#phone: { number: string; secret: string } | null = null;
	get matchNumber() {
		return this.#phone?.number ?? null;
	}
	cancelPhone() {
		this.#phone = null;
		this.#challengeId = null;
	}
	async pollPhone() {
		const current = this.#phone;
		if (!current || !this.#challengeId) return 'denied' as const;
		const result = await this.#client.request<
			{ status: 'denied' | 'pending' } | { status: 'authenticated'; session: SessionResponse }
		>('POST', '/auth/phone', { challengeId: this.#challengeId, secret: current.secret });
		if (current !== this.#phone) return 'denied' as const;
		if (result.status !== 'authenticated') return result.status;
		this.cancelPhone();
		return this.#adopt(result.session);
	}
	async linkPhone(password: string, code: string) {
		return (await this.#client.request<{ token: string }>('POST', '/me/phones/start', { password, code })).token;
	}
	async phones() {
		return this.#client.request<PhoneStatus>('GET', '/me/phones');
	}
	async revokePhone(id: string) {
		await this.#client.request('POST', '/me/phones/revoke', { id });
	}
	async reloadPhone() {
		await this.loadAccount();
	}

	async signIn(email: string, password: string): Promise<SignInStep> {
		const result = await this.#client.request<SignInResponse>('POST', '/auth/sign-in', { email, password });
		this.cancelPhone();
		if (result.status === 'two_factor') {
			this.#challengeId = result.challengeId;
			this.#phone = result.phone ?? null;
		}
		if (result.status === 'verify_email') this.#verificationId = result.verificationId;
		if (result.status !== 'authenticated') return { status: result.status };
		return { status: 'authenticated', userId: await this.#adopt(result.session) };
	}

	async confirmTwoFactor(code: string): Promise<UserId> {
		const session = await this.#client.request<SessionResponse>('POST', '/auth/two-factor', {
			challengeId: this.#challengeId,
			code,
		});
		this.cancelPhone();
		return this.#adopt(session);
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

	#scope(tenantId: TenantId) {
		const tenant = this.#db.table('tenants').find((row) => row.id === tenantId);
		const role = roleFor(this.#db, this.#userId, tenantId);
		return tenant && role ? { tenant, role } : null;
	}

	/** A token for the tenant, and sync of that tenant's data. */
	async switchTenant(tenantId: TenantId) {
		const switching = await this.#assertCanSwitch(tenantId);
		this.#client.adopt(await this.#client.request<SessionResponse>('POST', '/me/tenant', { tenantId }));
		if (switching) await this.#clearSync();
		this.#localTenant = tenantId;
		if (switching) await this.#sync.connect(this.#scope(tenantId));
		else await this.#sync.reconnect(this.#scope(tenantId));
		if (this.#userId) {
			try {
				await importWorkspace(this.#client, this.#legacy(), tenantId, this.#userId, this.#db);
			} catch (error) {
				this.#sync.reportImportError(error);
			}
		}
	}

	/** Signs the device out and wipes the synced data from it. */
	async signOut() {
		this.#preferences.write('clinks.signedOut', true);
		await this.#client.request('POST', '/auth/sign-out', {}).catch(() => undefined);
		this.#client.forget();
		await this.#clearSync();
		this.#db.clear();
	}

	requestPasswordReset(email: string) {
		return this.#client.request<void>('POST', '/auth/password-reset/request', { email });
	}

	resetPassword(input: { token: string; password: string }) {
		return this.#client.request<void>('POST', '/auth/password-reset', { token: input.token, password: input.password });
	}

	async createTenant(input: NewTenant, starterRows: (tenantId: TenantId) => Promise<StarterRows>): Promise<TenantId> {
		await this.#assertCanSwitch();
		const { tenantId } = await this.#client.request<{ tenantId: TenantId }>('POST', '/tenants', {
			name: input.companyName,
			industry: input.industry,
			modules: input.modules,
		});
		// Include the new membership in the first subscription request.
		const me = await this.loadAccount();
		await this.switchTenant(tenantId);
		const userRole = me.roles.find((role) => role.tenantId === tenantId && role.kind === 'user');
		// The tenant exists now; a failed invitation must not fail onboarding (it can be sent again in settings).
		const invitations = userRole ? input.invites : [];
		await Promise.allSettled(
			invitations.map((email) => this.#client.request('POST', '/tenant/invitations', { email, roleId: userRole!.id })),
		);
		if (input.demoData) {
			// One table after the other, so every row finds what it refers to.
			const rows = await starterRows(tenantId);
			for (const name of starterTableNames) await this.#sync.insert(starterSyncTables[name], rows[name]);
		}
		return tenantId;
	}

	invitationDetails(token: string) {
		return this.#client.request<InvitationDetails>('GET', `/invitations/${encodeURIComponent(token)}`);
	}

	async acceptInvitation(token: string, input: { firstName: string; lastName: string; password?: string }) {
		const result = await this.#client.request<{ tenantId: TenantId; session?: SessionResponse }>(
			'POST',
			`/invitations/${encodeURIComponent(token)}/accept`,
			input,
		);
		if (result.session) return { tenantId: result.tenantId, signedInAs: await this.#adopt(result.session) };
		await this.loadAccount();
		return { tenantId: result.tenantId, signedInAs: null };
	}

	async #clearSync() {
		await this.#sync.clear();
		this.#localTenant = null;
	}

	async #assertCanSwitch(targetTenant?: TenantId): Promise<boolean> {
		const leavingActive = this.#localTenant !== null && this.#localTenant !== targetTenant;
		if (leavingActive && (await this.#sync.pendingCount()) > 0) {
			throw this.#client.localError('error.ws.sync.switch_pending');
		}
		return leavingActive;
	}

	async #adopt(session: SessionResponse): Promise<UserId> {
		this.#preferences.remove('clinks.signedOut');
		this.#client.adopt(session);
		return this.#mirror();
	}

	async #mirror(): Promise<UserId> {
		return (await this.loadAccount()).user.id as UserId;
	}

	/** Reads the account from the API and copies it into the local database. */
	async loadAccount(): Promise<MeResponse> {
		const me = await this.#client.request<MeResponse>('GET', '/me');
		const oldUsers = this.#db.table('users');
		if (oldUsers.length && !oldUsers.some((user) => user.id === me.user.id)) await this.#clearSync();
		this.#userId = me.user.id as UserId;
		const rows = localRows(this.#db, me);
		this.#db.clear();
		this.#db.merge(rows);
		// The refresh session may have changed in another tab. Only a guarded switch can move SQLite.
		const local = this.#localTenant;
		await this.#sync.updateScope(local && local === me.tenantId ? this.#scope(local) : null);
		return me;
	}
}

/** The API's account as rows of the local database, keeping local-only fields (logo, address, …). */
function localRows(db: WorkspaceCache, me: MeResponse): Partial<Snapshot> {
	const now = new Date().toISOString();
	const stamps = (existing: { revision: number; createdAt: string } | undefined) => ({
		revision: (existing?.revision ?? 0) + 1,
		createdAt: existing?.createdAt ?? now,
		updatedAt: now,
	});
	const localUser = db.table('users').find((row) => row.id === me.user.id);
	const user: User = {
		password: '',
		...localUser,
		...me.user,
		id: me.user.id as UserId,
		...stamps(localUser),
	};
	const tenants = me.tenants.map((tenant): Tenant => {
		const local = db.table('tenants').find((row) => row.id === tenant.id);
		return {
			cancelledAt: null,
			paymentMethod: null,
			...local,
			...tenant,
			id: tenant.id as TenantId,
			plan: tenant.plan as PlanCode,
			...stamps(local),
		};
	});
	const roles = me.roles.map((role): Role => ({
		...role,
		id: role.id as RoleId,
		tenantId: role.tenantId as TenantId,
		permissions: role.permissions as Permission[],
		...stamps(db.table('roles').find((row) => row.id === role.id)),
	}));
	const memberships = me.memberships.map((membership): Membership => ({
		...membership,
		id: membership.id as MembershipId,
		tenantId: membership.tenantId as TenantId,
		userId: membership.userId as UserId,
		roleId: membership.roleId as RoleId,
		...stamps(db.table('memberships').find((row) => row.id === membership.id)),
	}));
	return { users: [user], tenants, roles, memberships };
}
