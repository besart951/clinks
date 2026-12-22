import { z } from 'zod';

export const offerItem = z.object({ kind: z.enum(['video', 'playlist']), id: z.uuid() });
const itemView = offerItem.extend({ title: z.string() });
const offerTerms = z.object({
	merchantId: z.uuid(),
	title: z.string().trim().min(1).max(160),
	terms: z.string().trim().min(1).max(5000),
	amountRappen: z.int().min(50).max(99999999),
	unit: z.enum(['day', 'month', 'year']),
	units: z.int().min(1).max(3660),
	startsAt: z.iso.datetime().nullable(),
	endsAt: z.iso.datetime().nullable(),
});
export const offerWrite = offerTerms
	.extend({
		id: z.uuidv7(),
		versionId: z.uuidv7(),
		revision: z.int().nonnegative(),
		items: z.array(offerItem).min(1).max(100),
	})
	.refine(
		(v) =>
			v.units <= { day: 3660, month: 36, year: 3 }[v.unit] &&
			(!v.startsAt || !v.endsAt || Date.parse(v.startsAt) < Date.parse(v.endsAt)) &&
			new Set(v.items.map((i) => i.kind + i.id)).size === v.items.length,
	);
export const offerView = offerTerms.extend({
	practiceSubscription: z.boolean().optional(),
	id: z.uuid(),
	versionId: z.uuid(),
	revision: z.int(),
	paused: z.boolean(),
	seller: z.string(),
	items: z.array(itemView),
	checkoutReady: z.boolean(),
});
export const publicOffer = offerView.omit({
	merchantId: true,
	revision: true,
	paused: true,
	practiceSubscription: true,
});
export const offerCatalog = z.array(publicOffer);
export const offerManagement = z.object({
	subscriptions: z.array(z.object({ id: z.uuid(), count: z.int().nonnegative() })).optional(),
	playlists: z.array(z.string()).optional(),
	offers: z.array(offerView),
	merchants: z.array(z.object({ id: z.uuid(), seller: z.string() })),
	choices: z.array(itemView),
});
export const offerSubscription = z.strictObject({ id: z.uuid(), revision: z.int().positive(), enabled: z.boolean() });
export type OfferSubscription = z.infer<typeof offerSubscription>;
export const offerPause = z.object({ id: z.uuid(), revision: z.int().positive(), paused: z.boolean() });
export type OfferWrite = z.infer<typeof offerWrite>;
export type OfferView = z.infer<typeof offerView>;
export type OfferPause = z.infer<typeof offerPause>;
export type OfferManagement = z.infer<typeof offerManagement>;
export type PublicOffer = z.infer<typeof publicOffer>;

/** Compare a repeated PUT against the immutable content; item order has no commercial meaning. */
export function sameOfferTerms(a: OfferWrite | OfferView, b: OfferWrite | OfferView): boolean {
	const targets = (o: OfferWrite | OfferView) =>
		o.items
			.map((i) => i.kind + ':' + i.id)
			.sort()
			.join(',');
	return (
		a.id === b.id &&
		a.versionId === b.versionId &&
		a.merchantId === b.merchantId &&
		a.title === b.title &&
		a.terms === b.terms &&
		a.amountRappen === b.amountRappen &&
		a.unit === b.unit &&
		a.units === b.units &&
		(a.startsAt ? Date.parse(a.startsAt) : null) === (b.startsAt ? Date.parse(b.startsAt) : null) &&
		(a.endsAt ? Date.parse(a.endsAt) : null) === (b.endsAt ? Date.parse(b.endsAt) : null) &&
		targets(a) === targets(b)
	);
}
