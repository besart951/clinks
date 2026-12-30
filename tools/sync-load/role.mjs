import { moduleKeys } from '../../packages/domain/src/access/modules.ts';
import { templateFor } from '../../packages/domain/src/tenancy/products.ts';
import { syncWorkflows, workspaceStreams } from '../../packages/domain/src/tenancy/sync-demand.ts';

export const lead = templateFor('spitex.lead');
export const roleStreams = workspaceStreams(
	{
		tenant: { id: 'test', plan: 'business', enabledModules: moduleKeys },
		role: { tenantId: 'test', permissions: lead.permissions },
	},
	syncWorkflows,
);
