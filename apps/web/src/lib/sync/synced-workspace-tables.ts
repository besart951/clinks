import { workspaceSchemas } from '@clinks/contracts/workspace-schemas';
import { syncedTables } from '@clinks/sync-schema/tables';
import type { WorkspaceCache } from '../data/database.ts';
import type { RequestContext } from '../data/repository.ts';
import type { WorkspaceTables } from '../data/workspace-api.ts';
import type { SyncEngine } from './sync-engine.svelte.ts';
import { SyncedRepository } from './synced-repository.ts';
import { SyncedWorkspaceReads } from './workspace-reads.ts';

/** The workspace's tables in the synced local database; the API checks every write when it goes up. */
export function syncedWorkspaceTables(
	engine: SyncEngine,
	context: RequestContext,
	db: WorkspaceCache,
): WorkspaceTables {
	const reads = new SyncedWorkspaceReads(engine, context);
	return {
		repository(table, visible) {
			const { read, write } = syncedTables[table];
			return new SyncedRepository(engine, context, { table, read, write, schema: workspaceSchemas[table], visible });
		},
		audit: { list: (where) => reads.activity(where) },
		myVisits() {
			const tenant = db.table('tenants').find((row) => row.id === context.tenantId());
			return reads.myVisits(tenant?.timeZone ?? 'Europe/Zurich');
		},
		people: () => reads.people(),
		async exportTenantData(accountData) {
			const { tenant, roles, memberships, invitations } = accountData;
			return { tenant, roles, memberships, invitations, ...(await reads.exportModules()) };
		},
	};
}
