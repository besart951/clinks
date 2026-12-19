import type { Services } from './context.ts';
import type { Db } from '@clinks/db/client';
import { inScope, setScope, type Tx } from '@clinks/db/scope';
import { renewalDays } from '@clinks/domain/care-order-window';
import type { OrderDates } from '@clinks/domain/care-services';
import { defaultClientStatus } from '@clinks/domain/client-status';
import type { CareOrderId, PartyId } from '@clinks/domain/ids';
import { planCodes, type ModuleKey, type Permission } from '@clinks/domain/modules';
import { orderNoticeKey, plansOrders, renewalDue } from '@clinks/domain/order-notice';
import { roleGrants } from '@clinks/domain/permissions';
import { planIncludes } from '@clinks/domain/plans';
import { calendarDateIn } from '@clinks/domain/spitex-release';
import { sql } from 'kysely';
import { uuid } from '../crypto.ts';
import { ApiError, forbidden } from '../errors.ts';
import { withPermission } from './permissions.ts';

async function planning(tx: Tx, tenantId: string, userId?: string) {
	const tenant = await tx
		.selectFrom('tenants')
		.select(['timeZone', 'enabledModules', 'plan'])
		.where('id', '=', tenantId)
		.executeTakeFirstOrThrow();
	const plan = planCodes.find((code) => code === tenant.plan);
	const booked = (module: ModuleKey) => !!plan && planIncludes(plan, module) && tenant.enabledModules.includes(module);
	const recipients = new Set<string>();
	if (booked('spitex')) {
		let query = tx
			.selectFrom('memberships as m')
			.innerJoin('roles as r', 'r.id', 'm.roleId')
			.select(['m.userId', 'r.kind', 'r.permissions'])
			.where('m.tenantId', '=', tenantId)
			.where('m.platformAccess', '=', false)
			.where('m.status', '=', 'active');
		if (userId) query = query.where('m.userId', '=', userId);
		for (const row of await query.execute()) {
			const role = { kind: row.kind, permissions: row.permissions as Permission[] };
			if (plansOrders({ booked, grants: (p) => roleGrants(role, p) })) recipients.add(row.userId);
		}
	}
	return { zone: tenant.timeZone, recipients };
}

/** Read dates only. A join on the active client role excludes archived, paused and departed clients. */
async function dueOrders(tx: Tx, tenantId: string, zone: string, now: Date, partyId?: string) {
	const day = calendarDateIn(now.toISOString(), zone);
	let query = tx
		.selectFrom('care_orders as o')
		.innerJoin('parties as p', 'p.id', 'o.partyId')
		.innerJoin('party_roles as r', 'r.partyId', 'p.id')
		.select(['o.id', 'o.partyId', 'o.validFrom', 'o.validUntil', 'r.status'])
		.where('o.tenantId', '=', tenantId)
		.where('o.validUntil', '>=', day)
		.where('p.archived', '=', false)
		.where('r.role', '=', 'client');
	if (partyId) query = query.where('o.partyId', '=', partyId);
	const grouped = new Map<PartyId, OrderDates[]>();
	for (const row of await query.execute()) {
		if ((row.status ?? defaultClientStatus) !== 'active') continue;
		const party = row.partyId as PartyId;
		const periods = grouped.get(party) ?? [];
		periods.push({ id: row.id as CareOrderId, partyId: party, validFrom: row.validFrom, validUntil: row.validUntil });
		grouped.set(party, periods);
	}
	const due = new Map<string, OrderDates>();
	for (const [party, orders] of grouped) {
		const order = renewalDue(orders, party, day);
		if (order) due.set(order.id, order);
	}
	return due;
}

async function retire(
	tx: Tx,
	tenantId: string,
	now: Date,
	recipients: ReadonlySet<string>,
	due: ReadonlyMap<string, OrderDates>,
) {
	const previous = await tx
		.selectFrom('auth.orderNotices')
		.select(['id', 'orderId', 'validUntil', 'threshold', 'userId'])
		.where('tenantId', '=', tenantId)
		.where('retiredAt', 'is', null)
		.execute();
	const obsolete = previous.filter(
		(row) =>
			!recipients.has(row.userId) ||
			due.get(row.orderId)?.validUntil !== row.validUntil ||
			row.threshold !== renewalDays,
	);
	if (obsolete.length) {
		await tx
			.updateTable('auth.orderNotices')
			.set({ retiredAt: now, updatedAt: now, revision: sql`revision+1` })
			.where(
				'id',
				'in',
				obsolete.map((row) => row.id),
			)
			.execute();
		// The personal DELETE policy also applies to a worker. Keep the tenant
		// fixed and limit each deletion to the original recipient and notice.
		for (const [recipient, rows] of Map.groupBy(obsolete, (row) => row.userId)) {
			await setScope(tx, { tenantId, userId: recipient });
			await tx
				.deleteFrom('notifications')
				.where(
					'id',
					'in',
					rows.map((row) => row.id),
				)
				.where('userId', '=', recipient)
				.execute();
		}
		await setScope(tx, { tenantId, userId: null });
	}
}
async function notify(tx: Tx, tenantId: string, recipients: ReadonlySet<string>, due: ReadonlyMap<string, OrderDates>) {
	let created = 0;
	const orders = [...due.values()];
	for (const userId of recipients) {
		// Bound parameters per insert, even when catching up on a large workspace.
		for (let offset = 0; offset < orders.length; offset += 500) {
			const batch = orders.slice(offset, offset + 500);

			const inserted = await tx
				.insertInto('auth.orderNotices')
				.values(
					batch.map((order) => ({
						id: uuid(),
						tenantId,
						userId,
						orderId: order.id,
						validUntil: order.validUntil,
						threshold: renewalDays,
						retiredAt: null,
					})),
				)
				.onConflict((oc) => oc.columns(['tenantId', 'userId', 'orderId', 'validUntil', 'threshold']).doNothing())
				.returning('id')
				.execute();
			if (!inserted.length) continue;
			await tx
				.insertInto('notifications')
				.values(
					inserted.map(({ id }) => ({
						id,
						tenantId,
						userId,
						kind: 'plan',
						isRead: false,
						href: '/notifications',
						message: { key: orderNoticeKey, params: {} },
					})),
				)
				.execute();
			created += inserted.length;
		}
	}
	return created;
}
async function reconcile(tx: Tx, tenantId: string, now: Date) {
	const { zone, recipients } = await planning(tx, tenantId);
	const due = recipients.size ? await dueOrders(tx, tenantId, zone, now) : new Map<string, OrderDates>();
	await retire(tx, tenantId, now, recipients, due);
	const created = await notify(tx, tenantId, recipients, due);
	// Advance to the next calendar day at the tenant, including 23/25 hour days.
	await tx
		.updateTable('auth.orderReviewQueue')
		.set({
			checkAfter: sql<Date>`(date_trunc('day',${now}::timestamptz at time zone ${zone}) + interval '1 day') at time zone ${zone}`,
		})
		.where('tenantId', '=', tenantId)
		.execute();
	return created;
}

export async function checkOrderNotices(db: Db, now: Date) {
	const workspaces = await db
		.selectFrom('auth.orderReviewQueue')
		.select('tenantId')
		.where('checkAfter', '<=', now)
		.orderBy('checkAfter')
		.execute();
	let total = 0;
	const failures: unknown[] = [];
	for (const { tenantId } of workspaces) {
		try {
			total += await inScope(db, { tenantId, userId: null }, async (tx) => {
				const job = await tx
					.selectFrom('auth.orderReviewQueue')
					.select('tenantId')
					.where('tenantId', '=', tenantId)
					.where('checkAfter', '<=', now)
					.forUpdate()
					.skipLocked()
					.executeTakeFirst();
				return job ? reconcile(tx, tenantId, now) : 0;
			});
		} catch (error) {
			failures.push(error);
		}
	}
	if (failures.length) throw new AggregateError(failures, 'Order review failed');
	return total;
}

/** The synced message never carries a client id. Resolve it only on an authorised
 * click, checking the actual dates again even before the next scheduled pass. */
export function orderNoticeTarget(db: Db, claims: { tenant_id?: string | null; sub: string }, id: string, now: Date) {
	return withPermission(db, claims, 'spitex.read', async (tx, { tenantId, userId }) => {
		const { recipients, zone } = await planning(tx, tenantId, userId);
		if (!recipients.has(userId)) throw forbidden();
		const notice = await tx
			.selectFrom('auth.orderNotices as n')
			.innerJoin('care_orders as o', 'o.id', 'n.orderId')
			.innerJoin('notifications as m', 'm.id', 'n.id')
			.select(['o.partyId', 'n.orderId', 'n.validUntil'])
			.where('n.id', '=', id)
			.where('n.userId', '=', userId)
			.where('n.tenantId', '=', tenantId)
			.where('n.retiredAt', 'is', null)
			.where('n.threshold', '=', renewalDays)
			.executeTakeFirst();
		if (
			!notice ||
			(await dueOrders(tx, tenantId, zone, now, notice.partyId)).get(notice.orderId)?.validUntil !== notice.validUntil
		)
			throw new ApiError(404, 'error.ws.not_found');
		return { partyId: notice.partyId };
	});
}
/** Poll only the due queue. This internal review also runs with mail delivery disabled. */
export function startOrderReviews({ db, now }: Pick<Services, 'db' | 'now'>) {
	let running = false;
	const check = async () => {
		if (running) return;
		running = true;
		try {
			await checkOrderNotices(db, now());
		} catch (error) {
			console.error(
				JSON.stringify({
					event: 'spitex.order_review_failed',
					errorType: error instanceof Error ? error.name : 'Error',
				}),
			);
		} finally {
			running = false;
		}
	};
	void check();
	const timer = setInterval(() => void check(), 60_000);
	timer.unref();
	return timer;
}
