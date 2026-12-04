import type { Tx } from '@clinks/db/scope';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import type { Services } from '../context.ts';
import type { CheckoutTerms } from './payment-gateway.ts';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import { ApiError } from '../../errors.ts';
export const unavailable = () => new ApiError(503, 'error.billing.unavailable');
export const conflict = () => new ApiError(409, 'error.conflict');
export const binding = (ctx: ViewerContext) => ({ tenantId: ctx.tenantId, userId: null });
export function orderQuery(tx: Tx, ctx: ViewerContext) {
	return tx
		.selectFrom('auth.mediaOrders as o')
		.innerJoin('mediaOfferVersions as v', 'v.id', 'o.offerVersionId')
		.select([
			'o.id',
			'o.tenantId',
			'o.scope',
			'o.viewerId',
			'o.offerVersionId',
			'o.paymentAccount',
			'o.seller',
			'o.sessionRef',
			'o.checkoutUrl',
			'o.subscriptionRef',
			'o.status',
			'o.revision',
			'o.updatedAt',
			'o.fullCheck',
			'o.createdAt',
			'v.unit',
			'v.units',
			'v.amountRappen',
			'v.title',
		])
		.where('o.tenantId', '=', ctx.tenantId)
		.where('o.scope', '=', ctx.scope);
}
export type Order = Awaited<ReturnType<ReturnType<typeof orderQuery>['executeTakeFirstOrThrow']>>;
export function paymentTerms(services: Services, o: Order): CheckoutTerms {
	return {
		orderId: o.id,
		account: o.paymentAccount,
		amountRappen: o.amountRappen,
		unit: o.unit,
		units: o.units,
		returnUrl: webLink(services.config.WEB_ORIGIN, publicRoutes.mediaOrders(o.tenantId, o.scope)),
		expiresAt: new Date(+o.createdAt + checkoutWindowMs),
	};
}
/** A pending order takes a payment for this long; its checkout page closes with it. */
export const checkoutWindowMs = 23 * 3600000;
export async function createSession(services: Services, tx: Tx, order: Order) {
	if (!services.mediaPayments) throw unavailable();
	if (order.status !== 'pending' || services.now().getTime() - order.createdAt.getTime() > checkoutWindowMs)
		return paymentTerms(services, order).returnUrl;
	if (order.checkoutUrl && order.sessionRef) return order.checkoutUrl;
	const session = await services.mediaPayments.create(paymentTerms(services, order));
	await tx
		.updateTable('auth.mediaOrders')
		.set({ sessionRef: session.session, checkoutUrl: session.url, nextCheckAt: services.now() })
		.where('id', '=', order.id)
		.execute();
	return session.url;
}
