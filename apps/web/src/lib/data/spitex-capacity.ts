import type { WindowChange } from '@clinks/contracts/spitex-capacity';
import type { CapacityPlan } from '@clinks/domain/spitex-capacity';
import type { CalendarDate } from '@clinks/domain/records';
import type { ApiClient } from './api-client.ts';

export interface CapacityRepository {
	get(weekStart: CalendarDate): Promise<CapacityPlan>;
	save(change: WindowChange): Promise<CapacityPlan>;
}
export function remoteCapacity(api: ApiClient): CapacityRepository {
	const path = '/spitex/capacity';
	return {
		get: (weekStart) => api.request('GET', path + '?weekStart=' + encodeURIComponent(weekStart)),
		save: (change) => api.request('PUT', path, change),
	};
}
