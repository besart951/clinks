import { computeMonthAvailability, suggestSeriesSlots } from '@clinks/domain/availability';
import type { availabilityQuery, seriesInput } from '@clinks/contracts/booking';
import type { z } from 'zod';
import type { Caller, Services, WithConfig } from '../context.ts';
import { availability } from './availability.ts';
import { branding } from './publication.ts';
import { inPractice } from './public-access.ts';

type Dependencies = Pick<Services, 'db' | 'limiter' | 'now'> & WithConfig<'WEB_ORIGIN'>;

export function bookingCatalog(services: Dependencies) {
	return {
		publicPage(slug: string, caller: Caller) {
			return inPractice(services, slug, caller, (tx, tenantId, config) =>
				branding(tx, tenantId, config, services.config.WEB_ORIGIN),
			);
		},
		month(slug: string, caller: Caller, q: z.infer<typeof availabilityQuery>) {
			return inPractice(services, slug, caller, async (tx, _tenantId, settings) =>
				computeMonthAvailability(await availability(tx, settings, q.typeId, services.now()), q.month, q.assigneeId),
			);
		},
		series(slug: string, caller: Caller, q: z.infer<typeof seriesInput>) {
			return inPractice(services, slug, caller, async (tx, _tenantId, settings) =>
				suggestSeriesSlots(await availability(tx, settings, q.typeId, services.now()), q.first, q.rhythm, q.count),
			);
		},
	};
}
