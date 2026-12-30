import { sql } from 'kysely';
import { inScope, type Tx } from '@clinks/db/scope';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { uuid } from '../../crypto.ts';
import type { Services, WithConfig } from '../context.ts';
import { changeMediaGrant } from './grants.ts';
import type { PaidPeriod } from '../ports/media-payments.ts';
import {
	orderQuery,
	type Order,
	paymentTerms,
	createSession,
	checkoutWindowMs,
	binding,
	unavailable,
} from './order-record.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'mediaPayments'> & WithConfig<'WEB_ORIGIN'>;

async function settle(tx: Tx, order: Order, period: PaidPeriod, now: Date) {
	const { tenantId, scope, viewerId } = order;
	let payment = await tx
		.selectFrom('auth.mediaSettlements')
		.selectAll()
		.where('orderId', '=', order.id)
		.where('paymentRef', '=', period.ref)
		.executeTakeFirst();
	if (!payment) {
		payment = await tx
			.insertInto('auth.mediaSettlements')
			.values({
				id: uuid(),
				tenantId,
				scope,
				orderId: order.id,
				paymentRef: period.ref,
				chargeRef: period.charge,
				startsAt: period.from,
				endsAt: period.until,
				receiptUrl: period.receipt,
				refunded: period.refunded,
			})
			.returningAll()
			.executeTakeFirstOrThrow();
	} else if (
		payment.refunded ||
		payment.startsAt.getTime() !== period.from.getTime() ||
		payment.endsAt.getTime() !== period.until.getTime() ||
		payment.chargeRef !== period.charge
	) {
		return;
	}
	const actor = { tenantId, scope, actorId: null };
	const grants = await tx
		.selectFrom('auth.mediaGrants')
		.selectAll()
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.where('sourceId', '=', payment.id)
		.where('source', '=', 'paid')
		.execute();
	if (period.refunded) {
		for (const g of grants.filter((g) => !g.revokedAt))
			await changeMediaGrant(
				tx,
				actor,
				{ operationId: uuid(), grantId: g.id, action: 'revoke', revision: g.revision },
				now,
			);
		if (!payment.refunded)
			await tx.updateTable('auth.mediaSettlements').set({ refunded: true }).where('id', '=', payment.id).execute();
		return;
	}
	if (grants.length) return;
	const items = await tx
		.selectFrom('mediaOfferItems')
		.select(['mediaVersionId', 'playlistVersionId'])
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.where('offerVersionId', '=', order.offerVersionId)
		.execute();
	for (const item of items)
		await changeMediaGrant(
			tx,
			actor,
			{
				operationId: uuid(),
				grantId: uuid(),
				action: 'issue',
				source: 'paid',
				sourceId: payment.id,
				viewerId,
				startsAt: payment.startsAt.toISOString(),
				endsAt: payment.endsAt.toISOString(),
				target: item.mediaVersionId
					? { kind: 'video', id: item.mediaVersionId }
					: { kind: 'playlist', id: item.playlistVersionId! },
			},
			now,
		);
}

export async function reconcileMediaOrder(services: Dependencies, ctx: ViewerContext, id: string) {
	const gateway = services.mediaPayments;
	if (!gateway) throw unavailable();
	const now = services.now();
	const candidate = await inScope(services.db, binding(ctx), async (tx) => {
		const order = await orderQuery(tx, ctx).where('o.id', '=', id).executeTakeFirst();
		if (!order) return null;
		if (!order.sessionRef) {
			if (order.status !== 'pending') return null;
			if (+now - +order.createdAt < checkoutWindowMs) return { order, session: null };
			await tx
				.updateTable('auth.mediaOrders')
				.set({ status: 'expired', nextCheckAt: sql`'infinity'::timestamptz` })
				.where('id', '=', id)
				.where('status', '=', 'pending')
				.where('sessionRef', 'is', null)
				.execute();
			return null;
		}
		let since: Date | undefined;
		if (!order.fullCheck) {
			const earliest = await tx
				.selectFrom('auth.mediaSettlements')
				.select((eb) => eb.fn.min('startsAt').as('start'))
				.where('orderId', '=', id)
				.where('endsAt', '>', new Date(+now - 90 * 86400000))
				.executeTakeFirst();
			since = new Date(Math.min(+(earliest?.start ?? now), +order.updatedAt) - 7 * 86400000);
		}
		return { order, session: order.sessionRef, since };
	});
	if (!candidate) return;
	if (!candidate.session) {
		await createSession(services, candidate.order);
		return;
	}
	// Fetching a paginated provider history must not occupy a database connection. A later
	// cancellation, signed event or successful reconciliation invalidates this sample.
	const current = await gateway.read(paymentTerms(services, candidate.order), candidate.session, now, candidate.since);
	return inScope(services.db, binding(ctx), async (tx) => {
		const order = await orderQuery(tx, ctx).where('o.id', '=', id).forUpdate('o').executeTakeFirst();
		if (!order || order.revision !== candidate.order.revision) return;
		for (const period of current.periods) await settle(tx, order, period, now);
		const closed = ['expired', 'ended', 'refunded'].includes(current.state);
		await tx
			.updateTable('auth.mediaOrders')
			.set({
				status: current.state,
				revision: order.revision + 1,
				fullCheck: false,
				subscriptionRef: current.subscription,
				updatedAt: now,
				nextCheckAt:
					closed && !current.periods.some((p) => !p.refunded && +p.until > +now - 90 * 86400000)
						? sql`'infinity'::timestamptz`
						: new Date(+now + (closed ? 86400000 : current.state === 'pending' ? 120000 : 3600000)),
			})
			.where('id', '=', id)
			.execute();
	});
}
export async function processMediaPayments(services: Dependencies) {
	if (!services.mediaPayments) return;
	const due = await sql<
		ViewerContext & { id: string }
	>`SELECT * FROM auth.claim_media_order_checks(${services.now()})`.execute(services.db);
	for (const row of due.rows) {
		try {
			await reconcileMediaOrder(services, row, row.id);
		} catch {
			// The claim expires even after provider/network failures. Never log gateway payloads or customer data.
			console.warn(JSON.stringify({ event: 'media.payment_check_retry' }));
		}
	}
}
export async function mediaPaymentEvent(services: Dependencies, raw: string, signature: string) {
	if (!services.mediaPayments) throw unavailable();
	const event = services.mediaPayments.event(raw, signature);
	if (event)
		await sql`SELECT auth.wake_media_order_checks(${event.account},${event.id},${event.ref})`.execute(services.db);
}
