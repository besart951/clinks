import { setScope, type Tx } from '@clinks/db/scope';
import { renewalDays } from '@clinks/domain/care-order-window';
import type { OrderDates } from '@clinks/domain/care-services';
import { orderNoticeKey, currentOrderNotice } from '@clinks/domain/order-notice';
import { sql } from 'kysely';
import { uuid } from '../../crypto.ts';

export async function retire(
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
	const obsolete = previous.filter((row) => !recipients.has(row.userId) || !currentOrderNotice(row, due));
	if (obsolete.length) {
		await tx
			.updateTable('auth.orderNotices')
			.set({ retiredAt: now, updatedAt: now, revision: sql`revision+1` })
			.where('tenantId', '=', tenantId)
			.where(sql<boolean>`id = any(${obsolete.map((row) => row.id)}::uuid[])`)
			.execute();
		// The personal DELETE policy also applies to a worker. Keep the tenant
		// fixed and limit each deletion to the original recipient and notice.
		for (const [recipient, rows] of Map.groupBy(obsolete, (row) => row.userId)) {
			await setScope(tx, { tenantId, userId: recipient });
			await tx
				.deleteFrom('notifications')
				.where('tenantId', '=', tenantId)
				.where(sql<boolean>`id = any(${rows.map((row) => row.id)}::uuid[])`)
				.where('userId', '=', recipient)
				.execute();
		}
		await setScope(tx, { tenantId, userId: null });
	}
}
export async function notify(
	tx: Tx,
	tenantId: string,
	recipients: ReadonlySet<string>,
	due: ReadonlyMap<string, OrderDates>,
) {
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
