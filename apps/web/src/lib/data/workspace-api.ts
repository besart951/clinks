import { folderDirectory } from './documents/folders.ts';
import type { RequestContext } from './repository.ts';
import type { WorkspaceTables } from './workspace-tables.ts';
import { activityCollections } from './collections/activity.ts';
import { careCollections } from './collections/care.ts';
import { partyCollections } from './collections/parties.ts';
import { timeCollections } from './collections/time.ts';

export type WorkspaceApi = ReturnType<typeof createWorkspaceApi>;

type QueryTable = {
	[K in keyof WorkspaceApi]: WorkspaceApi[K] extends { list: unknown } ? K : never;
}[keyof WorkspaceApi];
/** A loader may query the selected collections and has no write operations. */
export type ListQueries<Name extends QueryTable> = { readonly [K in Name]: Pick<WorkspaceApi[K], 'list'> };

// Both backends supply the same repositories. Visibility is evaluated for the current session on every read.
export function createWorkspaceApi(
	tables: WorkspaceTables,
	context: Pick<RequestContext, 'tenantId' | 'actorId' | 'can' | 'booked'>,
) {
	const repository = tables.repository.bind(tables);
	return {
		...partyCollections(repository, context),
		saveContact: tables.saveContact,
		...timeCollections(repository, context),
		...careCollections(repository, context),
		...activityCollections(repository, context),
		// Spitex visits are the plan: the calendar permission alone does not show them (see the sync streams).
		appointments: repository('appointments', (row) => row.kind !== 'spitex' || context.can('spitex.read')),
		folders: folderDirectory(repository('folders'), tables.removeFolder),
		documents: repository('documents'),
		invoices: repository('invoices'),
		expenses: repository('expenses'),
		saveExpenseReceipt: tables.saveExpenseReceipt,
		tasks: repository('tasks'),
		mails: repository('mails'),
		templates: repository('templates'),
		campaigns: repository('campaigns'),

		audit: tables.audit,
		myVisits: () => tables.myVisits(),
		people: () => tables.people(),
		exportTenantData: (data: Record<string, unknown[]>) => tables.exportTenantData(data),
	} as const;
}
