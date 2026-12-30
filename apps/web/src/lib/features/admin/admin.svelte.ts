import type { TenantId } from '@clinks/domain/ids';
import type { PlatformBackoffice, TenantOverview } from '../../data/account.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';

type AdminContext = Pick<Workspace, 'changes' | 'run'> & {
	readonly session: Pick<Workspace['session'], 'impersonate'>;
};

export const featureFlags = ['command_palette', 'beta_reports', 'assistant'] as const;

/** Platform backoffice for the super administrator: tenants, feature flags, support access. */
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

	get rows(): TenantOverview[] {
		const query = this.search.trim().toLowerCase();
		return (this.resource.data ?? []).filter((row) => !query || row.tenant.name.toLowerCase().includes(query));
	}

	setFlag(tenantId: TenantId, flag: string, enabled: boolean) {
		return this.#workspace.run(() => this.#platform.setFeatureFlag(tenantId, flag, enabled), {
			success: 'ui.ws.admin.flag_saved',
		});
	}

	/** Support access: view the tenant as one of its administrators, clearly marked by a banner. */
	async impersonate(tenantId: TenantId): Promise<boolean> {
		const members = await this.#platform.members(tenantId);
		const target = members.find((member) => member.role.kind === 'administrator') ?? members[0];
		if (!target) return false;
		await this.#workspace.session.impersonate(target.user.id, tenantId);
		return true;
	}
}
