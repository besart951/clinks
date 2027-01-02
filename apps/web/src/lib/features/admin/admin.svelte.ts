import type { TenantId } from '@clinks/domain/ids';
import type {
	PlatformBackoffice,
	PlatformCreatedTenant,
	PlatformCreateTenantInput,
	PlatformEntitlementChanges,
	TenantOverview,
} from '../../data/account.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';

type AdminContext = Pick<Workspace, 'changes' | 'run'> & {
	readonly session: Pick<Workspace['session'], 'impersonate'>;
};

export const featureFlags = ['command_palette', 'beta_reports', 'assistant', 'spitex_focused'] as const;

/** Platform backoffice for the super administrator: tenants, entitlements, feature flags, support access. */
export class AdminModel {
	readonly resource: Resource<TenantOverview[]>;
	search = $state('');
	#workspace: AdminContext;
	#platform: PlatformBackoffice;

	constructor(workspace: AdminContext, platform: PlatformBackoffice) {
		this.#workspace = workspace;
		this.#platform = platform;
		this.resource = new Resource(workspace.changes, ['tenants', 'memberships', 'parties', 'invoices'], () =>
			platform.tenants(),
		);
	}

	get canImpersonate(): boolean {
		return Boolean(this.#platform.members);
	}

	get rows(): TenantOverview[] {
		const query = this.search.trim().toLowerCase();
		return (this.resource.data ?? []).filter((row) => !query || row.tenant.name.toLowerCase().includes(query));
	}

	setFlag(tenantId: TenantId, flag: string, enabled: boolean) {
		return this.#workspace.run(() => this.#platform.setFeatureFlag(tenantId, flag, enabled), {
			success: 'ui.ws.admin.flag_saved',
		});
	}

	async updateEntitlements(tenantId: TenantId, changes: PlatformEntitlementChanges): Promise<boolean> {
		const saved = await this.#workspace.run(() => this.#platform.updateEntitlements(tenantId, changes), {
			success: 'ui.ws.admin.entitlements_saved',
		});
		if (saved) await this.resource.reload(true);
		return saved !== null;
	}

	async createTenant(input: PlatformCreateTenantInput): Promise<PlatformCreatedTenant | null> {
		const created = await this.#workspace.run(() => this.#platform.createTenant(input), {
			success: 'ui.ws.admin.provision_created',
		});
		if (created) await this.resource.reload(true);
		return created;
	}

	/** Support access: view the tenant as one of its administrators, clearly marked by a banner. */
	async impersonate(tenantId: TenantId): Promise<boolean> {
		if (!this.#platform.members) return false;
		const members = await this.#platform.members(tenantId);
		const target = members.find((member) => member.role.kind === 'administrator') ?? members[0];
		if (!target) return false;
		await this.#workspace.session.impersonate(target.user.id, tenantId);
		return true;
	}
}
