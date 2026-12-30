import { type Caller } from '../account.ts';
import type { ApiRequests } from '../http.ts';
import type { WorkspaceCache } from '../database.ts';

export interface AccountConnection {
	db: Pick<WorkspaceCache, 'table' | 'touch' | 'merge'>;
	caller: Caller;
	client: ApiRequests;
	refreshAccount: () => Promise<unknown>;
}
export function stamps() {
	const now = new Date().toISOString();
	return { createdAt: now, updatedAt: now, revision: 1 };
}
