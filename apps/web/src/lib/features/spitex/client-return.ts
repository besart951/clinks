import type { ListView } from '../../state/view-types.ts';
import type { Workspace } from '../../workspace-context.ts';
import type { ClientsModel } from './clients.svelte.ts';
import { routePath } from '../../navigation.ts';

type ClientReturnContext = {
	readonly session: Pick<Workspace['session'], 'can' | 'tenantId' | 'user'>;
};

type Filters = Pick<
	ClientsModel,
	'search' | 'status' | 'withoutNextVisit' | 'labels' | 'orderFilter' | 'insuranceOnly'
>;
type ReturnState = { owner: string; path: string; view: ListView; filters: Filters };

/** Single-use return from a file. A client name must not enter the URL, history state or persistent storage. */
const selections = new WeakMap<ClientReturnContext, ReturnState>();

function scope(workspace: ClientReturnContext) {
	const { tenantId, user } = workspace.session;
	return tenantId && user ? tenantId + '/' + user.id : null;
}

export function leaveList(workspace: ClientReturnContext, model: ClientsModel, view: ListView, url: URL | undefined) {
	selections.delete(workspace);
	const owner = scope(workspace);
	if (!url || !owner || (model.orderFilter === 'all' && !model.insuranceOnly) || !model.checksReady) return;
	const path = routePath(url);
	if (!path.startsWith('/spitex/clients/')) return;
	const { search, status, withoutNextVisit, labels, orderFilter, insuranceOnly } = model;
	selections.set(workspace, {
		owner,
		path,
		view,
		filters: { search, status, withoutNextVisit, labels: [...labels], orderFilter, insuranceOnly },
	});
}

export function resumeList(workspace: ClientReturnContext, url: URL | undefined) {
	const selection = selections.get(workspace);
	selections.delete(workspace);
	if (
		selection &&
		url &&
		routePath(url) === selection.path &&
		scope(workspace) === selection.owner &&
		workspace.session.can('spitex.read')
	)
		return selection;
	return null;
}
