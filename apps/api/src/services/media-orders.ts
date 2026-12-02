import { sql } from 'kysely';
import { uuid } from '../crypto.ts';
import { inScope } from '@clinks/db/scope';
import type { MediaOrderView } from '@clinks/contracts/media-orders';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { ApiError } from '../errors.ts';
import type { Services } from './context.ts';
import { catalogOffers } from './media-offers.ts';
import { resolveMediaViewer } from './media/viewer-identity.ts';
import { orderQuery, createSession, binding, unavailable, conflict } from './media-order-record.ts';
const missing = () => new ApiError(404, 'error.ws.not_found');
export async function openCheckout(
	services: Services,
	ctx: ViewerContext,
	token: string | undefined,
	input: { versionId: string; requestId: string },
) {
	if (!services.mediaPayments) throw unavailable();
	const orderId = await inScope(services.db, binding(ctx), async (tx) => {
		const { viewerId } = await resolveMediaViewer(tx, ctx, token, services.now());
		await sql`SELECT pg_advisory_xact_lock(hashtextextended(${viewerId + ':' + input.versionId},0))`.execute(tx);
		const previous = await orderQuery(tx, ctx)
			.innerJoin('auth.mediaCheckoutRequests as request', 'request.orderId', 'o.id')
			.where('request.requestId', '=', input.requestId)
			.executeTakeFirst();
		if (previous) {
			if (previous.viewerId !== viewerId || previous.offerVersionId !== input.versionId) throw conflict();
			return previous.id;
		}
		const offer = (await catalogOffers(tx, ctx, services.now(), true, input.versionId)).find(
			(v) => v.versionId === input.versionId && v.checkoutReady,
		);
		if (!offer) throw missing();
		const merchant = await tx
			.selectFrom('auth.mediaMerchants as m')
			.innerJoin('mediaOfferVersions as v', 'v.merchantId', 'm.id')
			.select(['m.seller', 'm.paymentAccount'])
			.where('v.id', '=', offer.versionId)
			.where('m.approved', '=', true)
			.where('m.checkoutApproved', '=', true)
			.executeTakeFirst();
		if (!merchant?.paymentAccount) throw unavailable();
		const created = await tx
			.insertInto('auth.mediaOrders')
			.values({
				id: uuid(),
				createdAt: services.now(),
				updatedAt: services.now(),
				nextCheckAt: services.now(),
				...ctx,
				viewerId,
				offerVersionId: input.versionId,
				paymentAccount: merchant.paymentAccount,
				seller: merchant.seller,
			})
			.onConflict((c) => c.doNothing())
			.returning('id')
			.executeTakeFirst();
		const candidate =
			created ??
			(await orderQuery(tx, ctx)
				.where('o.viewerId', '=', viewerId)
				.where('o.offerVersionId', '=', input.versionId)
				.where('o.status', '=', 'pending')
				.executeTakeFirst());
		if (!candidate) throw conflict();
		const alias = await tx
			.insertInto('auth.mediaCheckoutRequests')
			.values({ ...ctx, requestId: input.requestId, orderId: candidate.id })
			.onConflict((c) => c.column('requestId').doNothing())
			.returning('id')
			.executeTakeFirst();
		if (!alias) throw conflict();
		return candidate.id;
	});
	// Commit the binding before contacting the provider. Recover identical requests after a network interruption.
	return inScope(services.db, binding(ctx), async (tx) => {
		const viewer = await resolveMediaViewer(tx, ctx, token, services.now());
		const order = await orderQuery(tx, ctx)
			.where('o.id', '=', orderId)
			.where('o.viewerId', '=', viewer.viewerId)
			.forUpdate('o')
			.executeTakeFirst();
		if (!order) throw missing();
		return { orderId, url: await createSession(services, tx, order) };
	});
}

export async function listMediaOrders(
	services: Services,
	ctx: ViewerContext,
	token: string | undefined,
): Promise<MediaOrderView[]> {
	return inScope(services.db, binding(ctx), async (tx) => {
		const { viewerId } = await resolveMediaViewer(tx, ctx, token, services.now());
		const orders = await orderQuery(tx, ctx)
			.where('o.viewerId', '=', viewerId)
			.orderBy('o.createdAt', 'desc')
			.execute();
		if (!orders.length) return [];
		const periods = await tx
			.selectFrom('auth.mediaSettlements')
			.selectAll()
			.where(
				'orderId',
				'in',
				orders.map((o) => o.id),
			)
			.orderBy('startsAt', 'desc')
			.execute();
		return orders.map((o) => ({
			id: o.id,
			title: o.title,
			seller: o.seller,
			amountRappen: o.amountRappen,
			unit: o.unit,
			units: o.units,
			createdAt: o.createdAt.toISOString(),
			status: o.status,
			canCancel:
				!!services.mediaPayments &&
				o.unit !== 'day' &&
				!!o.subscriptionRef &&
				['active', 'past_due'].includes(o.status),
			periods: periods
				.filter((p) => p.orderId === o.id)
				.map((p) => ({
					id: p.id,
					from: p.startsAt.toISOString(),
					until: p.endsAt.toISOString(),
					refunded: p.refunded,
					receipt: p.receiptUrl,
				})),
		}));
	});
}
export async function cancelOrder(services: Services, ctx: ViewerContext, token: string | undefined, id: string) {
	const gateway = services.mediaPayments;
	if (!gateway) throw unavailable();
	await inScope(services.db, binding(ctx), async (tx) => {
		const { viewerId } = await resolveMediaViewer(tx, ctx, token, services.now());
		const order = await orderQuery(tx, ctx)
			.where('o.id', '=', id)
			.where('o.viewerId', '=', viewerId)
			.forUpdate('o')
			.executeTakeFirst();
		if (!order) throw missing();
		if (['ending', 'ended'].includes(order.status)) return;
		if (!order.subscriptionRef || !['active', 'past_due'].includes(order.status)) throw conflict();
		await gateway.cancel(order.paymentAccount, order.subscriptionRef);
		await tx
			.updateTable('auth.mediaOrders')
			.set({ status: 'ending', revision: order.revision + 1, nextCheckAt: services.now() })
			.where('id', '=', id)
			.execute();
	});
}
