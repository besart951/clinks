import type { TableRequest } from '../../data/database.ts';
import { type RequestContext } from '../../data/repository.ts';
import type { CapacityRepository } from '../../data/spitex/capacity.ts';
import type { DemoBookingStore } from '../booking/state.ts';
import { demoTour } from './tour.ts';
import { demoSaveRule } from './visit-rules.ts';
import { demoSuggestions } from './suggestions.ts';
import { demoDutyWeeks } from './work-windows.ts';

export function demoCapacity(db: TableRequest, ctx: RequestContext, bookings: DemoBookingStore): CapacityRepository {
	return {
		...demoDutyWeeks(db, ctx),
		...demoSuggestions(db, ctx, bookings),
		...demoTour(db, ctx, bookings),
		saveRule: (id, input) =>
			db.request(
				() => demoSaveRule(db, ctx, bookings, id, input),
				['visitNeeds', 'appointments', 'notifications', 'audit'],
			),
	};
}
