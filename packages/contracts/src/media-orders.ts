import { z } from 'zod';
import { orderStatuses } from '@clinks/domain/media-orders';
export const orderStatus = z.enum(orderStatuses);
export const startMediaCheckout = z.object({ versionId: z.uuid(), requestId: z.uuid() });
export const checkoutLink = z.object({ orderId: z.uuid(), url: z.url({ protocol: /^https$/ }) });
export const mediaOrderView = z.object({
	id: z.uuid(),
	title: z.string(),
	seller: z.string(),
	amountRappen: z.int(),
	unit: z.enum(['day', 'month', 'year']),
	units: z.int(),
	status: orderStatus,
	createdAt: z.iso.datetime(),
	canCancel: z.boolean(),
	periods: z.array(
		z.object({
			id: z.uuid(),
			from: z.iso.datetime(),
			until: z.iso.datetime(),
			refunded: z.boolean(),
			receipt: z.url().nullable(),
		}),
	),
});
export type OrderStatus = z.infer<typeof orderStatus>;
export type MediaOrderView = z.infer<typeof mediaOrderView>;
