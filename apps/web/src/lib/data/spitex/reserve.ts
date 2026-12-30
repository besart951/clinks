import type { ReserveView } from '@clinks/contracts/spitex-reserve';
import type { ApiRequests } from '../http.ts';

export interface VisitReserveRepository {
	get(visitId: string): Promise<ReserveView>;
	save(visitId: string, revision: number, userIds: string[]): Promise<ReserveView>;
	decide(visitId: string, revision: number, userId: string, action: 'confirm' | 'decline'): Promise<ReserveView>;
}

export function remoteVisitReserve(api: ApiRequests): VisitReserveRepository {
	const path = (id: string) => '/spitex/visits/' + encodeURIComponent(id) + '/reserve';
	return {
		get: (id) => api.request('GET', path(id)),
		save: (id, revision, userIds) => api.request('PUT', path(id), { revision, userIds }),
		decide: (id, revision, userId, action) => api.request('POST', path(id) + '/' + action, { revision, userId }),
	};
}
