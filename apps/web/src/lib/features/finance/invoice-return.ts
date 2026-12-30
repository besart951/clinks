import type { Workspace } from '../../workspace-context.ts';
import type { InvoiceListModel } from './invoice-list.svelte.ts';
import { routePath } from '../../navigation.ts';

type InvoiceReturnContext = {
	readonly session: Pick<Workspace['session'], 'can' | 'tenantId' | 'user'>;
};

type Selection = Pick<InvoiceListModel, 'search' | 'status' | 'sort'>;
type ReturnState = { owner: string; path: string; selection: Selection };
/** One return from this invoice only. Keep contact searches out of URLs and persistent storage. */
const selections = new WeakMap<InvoiceReturnContext, ReturnState>();
function owner(workspace: InvoiceReturnContext) {
	const { tenantId, user } = workspace.session;
	return tenantId && user ? tenantId + '/' + user.id : null;
}
export function leaveInvoices(workspace: InvoiceReturnContext, model: InvoiceListModel, to: URL | undefined) {
	selections.delete(workspace);
	const scope = owner(workspace);
	if (!to || !scope) return;
	const path = routePath(to);
	if (!model.rows.some(({ invoice }) => path === '/finance/invoices/' + invoice.id)) return;
	const { search, status, sort } = model;
	selections.set(workspace, { owner: scope, path, selection: { search, status, sort } });
}
export function resumeInvoices(workspace: InvoiceReturnContext, from: URL | undefined) {
	const stored = selections.get(workspace);
	selections.delete(workspace);
	if (
		!stored ||
		!from ||
		stored.path !== routePath(from) ||
		stored.owner !== owner(workspace) ||
		!workspace.session.can('finance.read')
	)
		return null;
	return stored.selection;
}
