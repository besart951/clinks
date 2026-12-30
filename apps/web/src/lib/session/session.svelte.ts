import { AccountSelection, type SnapshotReader, type SelectedAccount, offlineAccount } from './account-selection.ts';
import { SessionCache, knownTenants } from './session-cache.ts';
import { SessionChanges } from './session-changes.ts';
import type { TenantId, UserId } from '@clinks/domain/ids';
import { membershipRole, moduleBooked, roleGrants } from '@clinks/domain/permissions';
import type { ModuleKey, Permission } from '@clinks/domain/modules';
import type { Membership, Role, Tenant, User } from '@clinks/domain/tenancy';
import type { SecureStorage } from '../platform/types.ts';
import type { SessionGateway, StoredSession, SignOutBlock } from './auth-gateway.ts';

export type SessionStatus = 'loading' | 'anonymous' | 'two_factor' | 'verify_email' | 'authenticated';

/**
 * The signed-in person. The gateway decides who that is (demo credentials or the real API); the account,
 * tenants and roles are then read from the local database. The offline snapshot stores no access tokens.
 */
export class Session {
	status = $state<SessionStatus>('loading');
	user = $state<User | null>(null);
	/** The address a sign-up waits to have confirmed, before there is a user to show. */
	pendingEmail = $state('');
	memberships = $state<Membership[]>([]);
	tenants = $state<Tenant[]>([]);
	roles = $state<Role[]>([]);
	tenantId = $state<TenantId | null>(null);
	impersonatorId = $state<UserId | null>(null);

	tenant = $derived(this.tenants.find((tenant) => tenant.id === this.tenantId) ?? null);
	membership = $derived(
		this.memberships.find(
			(membership) =>
				membership.userId === this.user?.id && membership.tenantId === this.tenantId && membership.status === 'active',
		) ?? null,
	);
	role = $derived(membershipRole(this.roles, this.membership));
	isSuperAdministrator = $derived(this.user?.globalRole === 'super_administrator');
	/** The tenant requires two-factor sign-in and this person has none yet: the API hands them none of its data. */
	twoFactorMissing = $derived((this.tenant?.requireTwoFactor ?? false) && !(this.user?.twoFactorEnabled ?? false));
	displayName = $derived(this.user ? `${this.user.firstName} ${this.user.lastName}`.trim() : '');

	readonly #account: AccountSelection;
	readonly #gateway: SessionGateway;
	readonly #cache: SessionCache;
	readonly #changes = new SessionChanges();
	#scopeVersion = 0;
	get scopeVersion() {
		return this.#scopeVersion;
	}

	readonly #onClear?: (tenantIds: readonly TenantId[]) => Promise<void> | void;

	constructor(
		account: SnapshotReader,
		gateway: SessionGateway,
		secure: SecureStorage,
		onClear?: (tenantIds: readonly TenantId[]) => Promise<void> | void,
	) {
		this.#account = new AccountSelection(account, gateway);
		this.#gateway = gateway;
		this.#cache = new SessionCache(secure);
		this.#onClear = onClear;
	}

	/** The mock API reads the caller from here, before any reactive state has settled. */
	callerId(): UserId | null {
		return this.status === 'authenticated' || this.status === 'verify_email' ? (this.user?.id ?? null) : null;
	}

	can(permission: Permission): boolean {
		return roleGrants(this.role, permission);
	}

	hasModule(module: ModuleKey): boolean {
		return this.tenant !== null && moduleBooked(this.tenant, module);
	}

	/** Settles once the stored session has been checked. */
	ready: Promise<void> = Promise.resolve();

	restore(): Promise<void> {
		this.ready = this.#changes.run(() => this.#restore());
		return this.ready;
	}

	async #restore() {
		const stored = this.#cache.stored();
		let offlineUser = stored?.userId;
		try {
			const resumed = await this.#gateway.resume(stored);
			if (!resumed) return this.#clear();
			if (resumed.userId !== offlineUser) {
				offlineUser = undefined;
				const previous = this.#cache.snapshot();
				if (stored || previous) await this.#onClear?.(knownTenants(this.tenantId, this.tenants, stored, previous));
				this.#cache.clear();
			}
			this.#apply(await this.#account.load(resumed.userId, offlineUser ? (stored?.tenantId ?? null) : null));
			this.impersonatorId = stored?.userId === resumed.userId ? stored.impersonatorId : null;
			this.status = resumed.verified ? 'authenticated' : 'verify_email';
			this.#persist(resumed.verified);
		} catch (error) {
			const cached = offlineAccount(this.#cache, offlineUser, stored?.tenantId ?? null, error);
			if (!cached || !stored) return this.#clear();
			this.status = stored.verified ? 'authenticated' : 'verify_email';
			this.#apply(cached, false);
			this.impersonatorId = stored.impersonatorId;
		}
	}

	signIn(email: string, password: string): Promise<SessionStatus> {
		return this.#changes.run(async () => {
			const step = await this.#gateway.signIn(email, password);
			if (step.status === 'authenticated') await this.#establish(step.userId);
			else {
				this.pendingEmail = email;
				this.status = step.status;
			}
			return this.status;
		});
	}

	confirmTwoFactor(code: string) {
		return this.#changes.run(async () => {
			if (this.status !== 'two_factor') return;
			const userId = await this.#gateway.confirmTwoFactor(code);
			if (userId) await this.#finishChallenge(userId);
		});
	}

	refreshPhone() {
		return this.#changes.run(async () => {
			if (!this.user) return;
			const id = this.user.id;
			await this.#gateway.refreshAccount?.();
			await this.#establish(id, this.tenantId);
		});
	}

	pollPhone() {
		return this.#changes.run(async () => {
			if (this.status !== 'two_factor') return 'denied' as const;
			const result = await this.#gateway.pollPhone?.();
			if (!result || result === 'denied' || result === 'pending') return result;
			return (await this.#finishChallenge(result)) ? ('authenticated' as const) : ('denied' as const);
		});
	}
	async #finishChallenge(userId: UserId) {
		const active = () => this.status === 'two_factor';
		if (active() && (await this.#establish(userId, null, active))) return true;
		// The gateway has accepted the factor while the user cancelled the challenge.
		await this.#gateway.signOut();
		return false;
	}

	cancelTwoFactor() {
		if (this.status !== 'two_factor') return;
		this.#gateway.cancelPhone?.();
		this.status = 'anonymous';
	}

	signUp(input: { firstName: string; lastName: string; email: string; password: string }) {
		return this.#changes.run(async () => {
			const user = await this.#gateway.signUp(input);
			this.user = user;
			this.pendingEmail = input.email;
			this.status = 'verify_email';
			this.#persist(false);
		});
	}

	verifyEmail(code: string) {
		return this.#changes.run(async () => {
			const userId = await this.#gateway.verifyEmail(code, this.user?.id ?? null);
			if (userId) await this.#establish(userId);
			else this.status = 'anonymous';
		});
	}

	resendVerification() {
		return this.#gateway.resendVerification();
	}

	switchTenant(tenantId: TenantId) {
		return this.#changes.run(async () => {
			if (tenantId === this.tenantId || !this.memberships.some((membership) => membership.tenantId === tenantId))
				return;
			await this.#gateway.switchTenant(tenantId);
			this.#scopeVersion++;
			this.tenantId = tenantId;
			this.#persist(true);
		});
	}

	/** A fresh token for the current tenant, once something changed whether the tenant admits this person. */
	reenterTenant() {
		return this.#changes.run(async () => {
			if (this.tenantId) await this.#gateway.switchTenant(this.tenantId);
		});
	}

	/** Re-reads user, tenants and roles after they were changed elsewhere. */
	refresh() {
		return this.#changes.refresh(
			async () => (this.user && this.status === 'authenticated' ? this.#account.read(this.user.id) : null),
			async (snapshot) => {
				this.#apply(await this.#account.select(snapshot, this.tenantId, this.tenantId));
				this.#persist(true);
			},
		);
	}

	/** Signs in as an account the gateway has just opened (e.g. by accepting an invitation). */
	adopt(userId: UserId, tenantId: TenantId) {
		return this.#changes.run(async () => {
			await this.#establish(userId, tenantId);
		});
	}

	impersonate(userId: UserId, tenantId: TenantId) {
		return this.#changes.run(async () => {
			if (this.#gateway.remote || !this.isSuperAdministrator || !this.user) return;
			const administratorId = this.user.id;
			this.#apply(await this.#account.load(userId, tenantId, this.tenantId));
			this.impersonatorId = administratorId;
			this.#persist(true);
		});
	}

	stopImpersonating() {
		return this.#changes.run(async () => {
			if (!this.impersonatorId) return;
			const administratorId = this.impersonatorId;
			this.#apply(await this.#account.load(administratorId, null, this.tenantId));
			this.impersonatorId = null;
			this.#persist(true);
		});
	}

	signOut(approval?: { version: number; discard: number }) {
		return this.#changes.run<void | SignOutBlock>(async () => {
			if (approval && approval.version !== this.#scopeVersion) return { unavailable: true };
			let blocked: SignOutBlock | void = undefined;
			try {
				blocked = await this.#gateway.signOut(approval?.discard);
				return blocked;
			} finally {
				if (!blocked) await this.#clear();
			}
		});
	}

	async #establish(userId: UserId, preferredTenant: TenantId | null = null, active: () => boolean = () => true) {
		const stored = this.#cache.stored();
		const cached = this.#cache.snapshot();
		const previousUserId = this.user?.id ?? stored?.userId ?? cached?.user.id ?? null;
		if (previousUserId && previousUserId !== userId) {
			await this.#onClear?.(knownTenants(this.tenantId, this.tenants, stored, cached));
		}
		const account = await this.#account.load(userId, preferredTenant);
		if (!active()) return false;
		this.#apply(account);
		this.status = 'authenticated';
		this.#persist(true);
		return true;
	}

	/** Publish the account only after the gateway has selected its tenant. */
	#apply({ snapshot, tenantId }: SelectedAccount, remember = true) {
		if (remember) this.#cache.remember(snapshot);
		if (this.tenantId !== tenantId || this.user?.id !== snapshot.user.id) this.#scopeVersion++;
		this.user = snapshot.user;
		this.memberships = snapshot.memberships;
		this.tenants = snapshot.tenants;
		this.roles = snapshot.roles;
		this.tenantId = tenantId;
	}

	#persist(verified: boolean) {
		if (!this.user) return;
		const value: StoredSession = {
			userId: this.user.id,
			tenantId: this.tenantId,
			impersonatorId: this.impersonatorId,
			verified,
		};
		this.#cache.save(value);
	}

	async #clear() {
		const stored = this.#cache.stored();
		const cached = this.#cache.snapshot();
		const tenantIds = knownTenants(this.tenantId, this.tenants, stored, cached);
		this.#scopeVersion++;
		this.status = 'anonymous';
		this.user = null;
		this.pendingEmail = '';
		this.memberships = [];
		this.tenants = [];
		this.roles = [];
		this.tenantId = null;
		this.impersonatorId = null;
		this.#cache.clear();
		await this.#onClear?.(tenantIds);
	}
}
