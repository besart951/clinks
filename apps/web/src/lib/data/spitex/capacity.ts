import type { WindowChange } from '@clinks/contracts/spitex-capacity';
import type { VisitRuleChange, VisitRuleResult } from '@clinks/contracts/visit-rules';
import type { CalendarDate } from '@clinks/domain/records';
import type { CapacityPlan } from '@clinks/domain/spitex-capacity';
import type { ApiRequests } from '../http.ts';
import type { DropCommand, PlanCommand, PlanResult } from '@clinks/contracts/tour';
import type { Placement, TourDay } from '@clinks/domain/tour-slots';

export interface TourRepository {
	ensureWeek(date: string): Promise<{ created: number }>;
	slots(date: string): Promise<TourDay>;
	place(cmd: DropCommand): Promise<Placement>;
	revise(cmd: PlanCommand): Promise<PlanResult>;
}
export interface VisitRuleRepository {
	saveRule(id: string, change: VisitRuleChange): Promise<VisitRuleResult>;
}
export interface DutyWeekRepository {
	get(weekStart: CalendarDate): Promise<CapacityPlan>;
	save(change: WindowChange): Promise<CapacityPlan>;
}
export type CapacityRepository = TourRepository & VisitRuleRepository & DutyWeekRepository;

export function remoteCapacity(api: ApiRequests): CapacityRepository {
	const path = '/spitex/capacity';
	return {
		ensureWeek: (date) => api.request('POST', '/spitex/tour/week', { date }),
		slots: (date) => api.request('GET', '/spitex/tour/slots?date=' + encodeURIComponent(date)),
		place: (cmd) => api.request('POST', '/spitex/tour/assign', cmd),
		revise: (cmd) => api.request('POST', '/spitex/tour/plan', cmd),
		saveRule: (id, change) => api.request('POST', '/spitex/needs/' + encodeURIComponent(id) + '/rules', change),
		get: (weekStart) => api.request('GET', path + '?weekStart=' + encodeURIComponent(weekStart)),
		save: (change) => api.request('PUT', path, change),
	};
}
