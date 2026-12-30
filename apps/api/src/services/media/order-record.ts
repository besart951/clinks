import { inScope, type Tx } from '@clinks/db/scope';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import type { Services, WithConfig } from '../context.ts';
import type { CheckoutTerms } from '../ports/media-payments.ts';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import { ApiError } from '../../errors.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'mediaPayments'> & WithConfig<'WEB_ORIGIN'>;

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
export function paymentTerms(services: Dependencies, o: Order): CheckoutTerms {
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
export async function createSession(services: Dependencies, order: Order) {
	if (!services.mediaPayments) throw unavailable();
	const terms = paymentTerms(services, order);
	if (order.status !== 'pending') return terms.returnUrl;
	if (+services.now() >= +order.createdAt + checkoutWindowMs) throw conflict();
	if (order.checkoutUrl && order.sessionRef) return order.checkoutUrl;
	// Concurrent callers use the same immutable order-based gateway idempotency key.
	const session = await services.mediaPayments.create(terms);
	return inScope(services.db, binding(order), async (tx) => {
		const current = await tx
			.selectFrom('auth.mediaOrders')
			.select(['sessionRef', 'checkoutUrl', 'status'])
			.where('id', '=', order.id)
			.forUpdate()
			.executeTakeFirstOrThrow();
		if (current.status !== 'pending') return terms.returnUrl;
		if (current.sessionRef) {
			if (current.sessionRef !== session.session || !current.checkoutUrl) throw conflict();
			return current.checkoutUrl;
		}
		await tx
			.updateTable('auth.mediaOrders')
			.set({ sessionRef: session.session, checkoutUrl: session.url, nextCheckAt: services.now() })
			.where('id', '=', order.id)
			.execute();
		return session.url;
	});
}
