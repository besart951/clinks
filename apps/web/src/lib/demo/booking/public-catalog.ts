import { publicBooking } from '@clinks/contracts/booking';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import { computeMonthAvailability, suggestSeriesSlots } from '@clinks/domain/availability';
import { publishedCatalog } from '@clinks/domain/booking-catalog';
import { type PublicBookingRepository } from '../../data/booking/public.ts';
import type { BookingContext } from './public-state.ts';

export function catalogOperations(
	ctx: Pick<BookingContext, 'data' | 'input' | 'practice'>,
	baseUrl: string,
	hasCatalog: (tenant: string) => boolean,
): Pick<PublicBookingRepository, 'details' | 'month' | 'series'> {
	const { practice, data, input } = ctx;
	return {
		async details(key) {
			const { tenant, s, brand } = practice(key);
			return publicBooking.parse({
				practice: { ...brand, ...s.settings, phone: s.settings.publicPhone },
				mediaCatalogUrl: hasCatalog(tenant) ? webLink(baseUrl, publicRoutes.mediaCatalog(tenant, 'physio')) : undefined,
				...publishedCatalog(
					s.types,
					brand.therapists.filter((t) => s.rules[t.userId]?.some((r) => r.bookableOnline)),
				),
			});
		},
		async month(key, type, month, staff) {
			const { tenant, s } = practice(key);
			return computeMonthAvailability(input(s, tenant, type, data()), month, staff);
		},
		async series(key, series) {
			const { tenant, s } = practice(key);
			return suggestSeriesSlots(input(s, tenant, series.typeId, data()), series.first, series.rhythm, series.count);
		},
	};
}
