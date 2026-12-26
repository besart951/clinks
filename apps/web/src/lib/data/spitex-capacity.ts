import type { VisitRuleChange, VisitRuleResult } from '@clinks/contracts/visit-rules';
import type { AssignSuggestion, SuggestionList } from '@clinks/contracts/spitex-suggestions';
import type { WindowChange } from '@clinks/contracts/spitex-capacity';
import type { CapacityPlan } from '@clinks/domain/spitex-capacity';
import type { CalendarDate } from '@clinks/domain/records';
import type { ApiClient } from './api-client.ts';

import type { TourDay, Placement } from '@clinks/domain/tour-slots';
import type { DropCommand, PlanCommand, PlanResult } from '@clinks/contracts/tour';
export interface CapacityRepository {
	ensureWeek(date: string): Promise<{ created: number }>;
	slots(date: string): Promise<TourDay>;
	place(cmd: DropCommand): Promise<Placement>;
	revise(cmd: PlanCommand): Promise<PlanResult>;
	saveRule(id: string, change: VisitRuleChange): Promise<VisitRuleResult>;
	get(weekStart: CalendarDate): Promise<CapacityPlan>;
	save(change: WindowChange): Promise<CapacityPlan>;
	suggestions(visitId: string): Promise<SuggestionList>;
	assign(visitId: string, selection: AssignSuggestion): Promise<{ revision: number }>;
}
export function remoteCapacity(api: ApiClient): CapacityRepository {
	const path = '/spitex/capacity';
	const suggestions = (id: string) => '/spitex/visits/' + encodeURIComponent(id) + '/suggestions';
	return {
		ensureWeek: (date) => api.request('POST', '/spitex/tour/week', { date }),
		slots: (date) => api.request('GET', '/spitex/tour/slots?date=' + encodeURIComponent(date)),
		place: (cmd) => api.request('POST', '/spitex/tour/assign', cmd),
		revise: (cmd) => api.request('POST', '/spitex/tour/plan', cmd),
		saveRule: (id, change) => api.request('POST', '/spitex/needs/' + encodeURIComponent(id) + '/rules', change),
		get: (weekStart) => api.request('GET', path + '?weekStart=' + encodeURIComponent(weekStart)),
		save: (change) => api.request('PUT', path, change),
		suggestions: (id) => api.request('GET', suggestions(id)),
		assign: (id, selection) => api.request('POST', suggestions(id), selection),
	};
}
