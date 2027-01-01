import { checkContactRoles } from '../data/collections/party-access.ts';
import { prepareExpenseReceipt } from '../data/finance/expense-receipt.ts';
import { syncedFolderRemoval } from './folder-removal.ts';
import { workspaceSchemas } from '@clinks/contracts/workspace-schemas';
import { syncedTables, type SyncedTableName } from '@clinks/sync-schema/tables';
import type { TableReader } from '../data/database.ts';
import type { RequestContext } from '../data/repository.ts';
import type { WorkspaceTables, TableRow } from '../data/workspace-tables.ts';
import { type SqlWriter, type ActiveScope, scopedRead, scopedTransaction, type SyncStore } from './store.ts';
import { SyncedRepository } from './synced-repository.ts';
import { teamRows, exportModules } from './workspace-reads.ts';
import { activityRows } from './activity.ts';
import { visitRows } from './visits.ts';

/** The workspace's tables in the synced local database; the API checks every write when it goes up. */
export function syncedWorkspaceTables(store: SyncStore, context: RequestContext, db: TableReader): WorkspaceTables {
	function repository<Name extends SyncedTableName>(table: Name, visible?: (row: TableRow<Name>) => boolean) {
		const { read, write } = syncedTables[table];
		return new SyncedRepository<TableRow<Name>>(store, context, {
			table,
			read,
			write,
			schema: workspaceSchemas[table],
			visible,
		});
	}
	return {
		removeFolder: syncedFolderRemoval(store, context),
		repository,
		saveContact(change) {
			const parties = repository('parties');
			const writes = change.prepare<(tx: SqlWriter, scope: ActiveScope) => Promise<unknown>>({
				parties,
				people: repository('party_people'),
				organisations: repository('party_organizations'),
				points: repository('party_contact_points'),
				addresses: repository('party_addresses'),
				roles: repository('party_roles'),
				links: repository('party_links'),
				referrers: repository('referrer_facets'),
			});
			const current = parties.prepareGet(change.id);
			return scopedTransaction(store, context, ['contacts.read', 'contacts.write'], async (tx, scope) => {
				for (const write of writes) {
					scope.check();
					checkContactRoles(context, change);
					await write(tx, scope);
				}
				const party = await current(tx, scope);
				checkContactRoles(context, change);
				return party;
			});
		},

		saveExpenseReceipt(change) {
			const { receipt, entry } = prepareExpenseReceipt(change, repository('documents'), repository('expenses'));
			return scopedTransaction(
				store,
				context,
				[syncedTables.documents.write, syncedTables.expenses.write],
				async (tx, scope) => {
					await receipt(tx, scope);
					scope.check();
					return entry(tx, scope);
				},
			);
		},
		audit: {
			list: (where) =>
				scopedRead(store, context, 'audit.read', (tx, { tenantId }) => activityRows(tx, tenantId, where)),
		},
		myVisits() {
			const tenant = db.table('tenants').find((row) => row.id === context.tenantId());
			return scopedRead(store, context, 'spitex.own.read', (tx, scope) =>
				visitRows(tx, scope, tenant?.timeZone ?? 'Europe/Zurich'),
			);
		},
		people: () =>
			context.tenantId()
				? scopedRead(store, context, null, (tx, { tenantId }) => teamRows(tx, tenantId))
				: Promise.resolve([]),
		async exportTenantData(accountData) {
			return {
				...(await scopedRead(store, context, 'settings.manage', (tx, scope) => exportModules(tx, scope, context))),
				...accountData,
			};
		},
	};
}
