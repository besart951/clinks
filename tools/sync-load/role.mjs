import { moduleKeys } from '../../packages/domain/src/modules.ts';
import { templateFor } from '../../packages/domain/src/products.ts';
import { syncWorkflows, workspaceStreams } from '../../packages/domain/src/sync-demand.ts';

export const lead = templateFor('spitex.lead');
export const roleStreams = workspaceStreams(
	{
		tenant: { id: 'test', plan: 'business', enabledModules: moduleKeys },
		role: { tenantId: 'test', permissions: lead.permissions },
	},
	syncWorkflows,
);
