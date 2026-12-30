import type { MeResponse } from '@clinks/contracts/account/me';
import type { SessionResponse } from '@clinks/contracts/account/sign-in';
import type { TenantId, UserId } from '@clinks/domain/ids';
import type { SyncedTableName } from '@clinks/sync-schema/tables';
import { roleFor } from '../data/account.ts';
import { type WorkspaceCache } from '../data/database.ts';
import type { ApiRequests, LocalErrors, SessionTokens } from '../data/http.ts';
import { importWorkspace } from '../data/import-workspace.ts';
import { starterTableNames, type StarterRows } from '../data/starter-data.ts';
import type { WorkspaceTransition } from '../data/workspace-transition.ts';
import type { SyncEngine } from '../sync/sync-engine.svelte.ts';
import type { NewTenant, SignOutBlock, StoredSession } from './auth-gateway.ts';
import { localRows } from './account-rows.ts';

type Handoff = Pick<WorkspaceTransition, 'change'>;
type TenantSync = Pick<
	SyncEngine,
	'clear' | 'connect' | 'reconnect' | 'updateScope' | 'insert' | 'pendingCount' | 'reportImportError'
>;
type SessionClient = ApiRequests & LocalErrors & Pick<SessionTokens, 'adopt'>;
type AccountCache = Pick<WorkspaceCache, 'table' | 'replaceSnapshot' | 'clear'>;
type ImportSource = () => Pick<WorkspaceCache, 'table' | 'removeImported'>;

/** Where each table of the starter set is synced. */
const starterSyncTables = {
	parties: 'parties',
	partyPeople: 'party_people',
	partyContactPoints: 'party_contact_points',
	partyAddresses: 'party_addresses',
	appointments: 'appointments',
	tasks: 'tasks',
} as const satisfies Record<(typeof starterTableNames)[number], SyncedTableName>;

/** Owns the active SQLite scope and guards all changes of tenant, including onboarding. */
export class RemoteTenantSession {
	readonly #sync: TenantSync;
	readonly #transition: Handoff;
	readonly #db: AccountCache;
	readonly #client: SessionClient;
	readonly #legacy: ImportSource;
	#localTenant: TenantId | null = null;
	#userId: UserId | null = null;
	constructor(client: SessionClient, db: AccountCache, sync: TenantSync, legacy: ImportSource, transition: Handoff) {
		this.#transition = transition;
		this.#sync = sync;
		this.#db = db;
		this.#client = client;
		this.#legacy = legacy;
	}
	remember(stored: StoredSession | null) {
		// A cached offline workspace still owns its SQLite queue after a page reload.
		if (stored) this.#localTenant ??= stored.tenantId;
	}
	clear() {
		return this.#transition.change(async (switched) => {
			switched();
			await this.#forgetWorkspace(this.#db.table('users').length > 0);
		});
	}
	signOut(endSession: () => Promise<void>, discardUpTo?: number): Promise<void | SignOutBlock> {
		return this.#transition.change<void | SignOutBlock>(async (switched) => {
			if (discardUpTo !== undefined) {
				try {
					const pending = await this.#sync.pendingCount();
					if (pending > discardUpTo) return { pending };
				} catch {
					return { unavailable: true };
				}
			}
			switched();
			await endSession();
			await this.#forgetWorkspace(true);
		});
	}
	async #forgetWorkspace(clearSync: boolean) {
		try {
			if (clearSync) await this.#clearSync();
		} finally {
			this.#userId = null;
			this.#db.clear();
		}
	}
	#scope(tenantId: TenantId) {
		const tenant = this.#db.table('tenants').find((row) => row.id === tenantId);
		const role = roleFor(this.#db, this.#userId, tenantId);
		return tenant && role ? { tenant, role } : null;
	}

	/** A token for the tenant, and sync of that tenant's data. */
	switchTenant(tenantId: TenantId) {
		return this.#transition.change((switched) => this.#select(tenantId, switched));
	}

	async #select(tenantId: TenantId, switched: () => void) {
		const switching = await this.#assertCanSwitch(tenantId);
		const session = await this.#client.request<SessionResponse>('POST', '/me/tenant', { tenantId });
		switched();
		this.#client.adopt(session);
		if (switching) await this.#clearSync();
		this.#localTenant = tenantId;
		if (switching) await this.#sync.connect(this.#scope(tenantId));
		else await this.#sync.reconnect(this.#scope(tenantId));
		if (this.#userId) {
			try {
				await importWorkspace(
					(batch) => this.#client.request('POST', '/sync/import', batch),
					this.#legacy(),
					tenantId,
					this.#userId,
					this.#db,
				);
			} catch (error) {
				this.#sync.reportImportError(error);
			}
		}
	}

	/** Hold the workspace until the starter rows for this tenant are recorded. */
	createTenant(input: NewTenant, starterRows: (tenantId: TenantId) => Promise<StarterRows>): Promise<TenantId> {
		return this.#transition.change(async (switched) => {
			await this.#assertCanSwitch();
			const { tenantId } = await this.#client.request<{ tenantId: TenantId }>('POST', '/tenants', {
				name: input.companyName,
				industry: input.industry,
				modules: input.modules,
			});
			// Include the new membership in the first subscription request.
			const me = await this.loadAccount();
			await this.#select(tenantId, switched);
			const userRole = me.roles.find((role) => role.tenantId === tenantId && role.kind === 'user');
			// The tenant exists now; a failed invitation must not fail onboarding (it can be sent again in settings).
			const invitations = userRole ? input.invites : [];
			await Promise.allSettled(
				invitations.map((email) =>
					this.#client.request('POST', '/tenant/invitations', { email, roleId: userRole!.id }),
				),
			);
			if (input.demoData) {
				// One table after the other, so every row finds what it refers to.
				const rows = await starterRows(tenantId);
				for (const name of starterTableNames) await this.#sync.insert(starterSyncTables[name], rows[name]);
			}
			return tenantId;
		});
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

	/** Reads the account from the API and copies it into the local database. */
	async loadAccount(): Promise<MeResponse> {
		const me = await this.#client.request<MeResponse>('GET', '/me');
		const oldUsers = this.#db.table('users');
		if (oldUsers.length && !oldUsers.some((user) => user.id === me.user.id)) await this.clear();

		const rows = localRows(this.#db, me);
		this.#db.replaceSnapshot(rows);
		this.#userId = me.user.id as UserId;
		// The refresh session may have changed in another tab. Only a guarded switch can move SQLite.
		const local = this.#localTenant;
		await this.#sync.updateScope(local && local === me.tenantId ? this.#scope(local) : null);
		return me;
	}
}
