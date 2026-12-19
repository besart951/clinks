import type { PublicOffer } from '@clinks/contracts/media-offers';

const billingKeys = {
	day: ['ui.ws.videos.billing_day', 'ui.ws.videos.billing_day_single'],
	month: ['ui.ws.videos.billing_month', 'ui.ws.videos.billing_month_single'],
	year: ['ui.ws.videos.billing_year', 'ui.ws.videos.billing_year_single'],
} as const;

/** The same cadence in the price list, public offer and the recipient's purchase history. */
export function billingKey({ unit, units }: Pick<PublicOffer, 'unit' | 'units'>) {
	return billingKeys[unit][units === 1 ? 1 : 0];
}
