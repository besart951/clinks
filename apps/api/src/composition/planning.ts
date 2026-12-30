import { saveVisitRule } from '../services/spitex/visit-rules.ts';
import { visitSuggestions, assignSuggestion } from '../services/spitex/suggestions.ts';
import { visitReserve } from '../services/spitex/reserve.ts';
import { capacityWeek } from '../services/spitex/capacity.ts';
import { tourSlots } from '../services/spitex/tour-slots.ts';
import { revisePlan } from '../services/spitex/tour-plan.ts';
import { ensureTourWeek, assignTour } from '../services/spitex/tour.ts';
import { decideVacation } from '../services/time/vacations.ts';
import { orderNoticeTarget } from '../services/spitex/order-target.ts';
import type { Services } from '../services/context.ts';
import type { AccessClaims } from '../tokens.ts';

export function planningServices(services: Services) {
	return {
		saveVisitRule: saveVisitRule.bind(null, services),
		visitSuggestions: visitSuggestions.bind(null, services),
		assignSuggestion: assignSuggestion.bind(null, services),
		visitReserve: visitReserve.bind(null, services),
		capacityWeek: capacityWeek.bind(null, services),
		ensureTourWeek: ensureTourWeek.bind(null, services),
		tourSlots: tourSlots.bind(null, services),
		assignTour: assignTour.bind(null, services),
		revisePlan: revisePlan.bind(null, services),
		decideVacation: decideVacation.bind(null, services),
		orderNoticeTarget: (claims: AccessClaims, id: string) => orderNoticeTarget(services.db, claims, id, services.now()),
	};
}
