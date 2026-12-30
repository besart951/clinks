import type { Db } from '@clinks/db/client';
import { currentOrderNotice } from '@clinks/domain/order-notice';
import { ApiError, forbidden } from '../../errors.ts';
import { withPermission } from '../permissions.ts';
import { dueOrders, orderRecipients } from './order-review.ts';

/** The synced message never carries a client id. Resolve it only on an authorised
 * click, checking the actual dates again even before the next scheduled pass. */
export function orderNoticeTarget(db: Db, claims: { tenant_id?: string | null; sub: string }, id: string, now: Date) {
	return withPermission(db, claims, 'spitex.read', async (tx, { tenantId, userId }) => {
		const { recipients, zone } = await orderRecipients(tx, tenantId, userId);
		if (!recipients.has(userId)) throw forbidden();
		const notice = await tx
			.selectFrom('auth.orderNotices as n')
			.innerJoin('care_orders as o', 'o.id', 'n.orderId')
			.innerJoin('notifications as m', 'm.id', 'n.id')
			.select(['o.partyId', 'n.orderId', 'n.validUntil', 'n.threshold'])
			.where('n.id', '=', id)
			.where('n.userId', '=', userId)
			.where('n.tenantId', '=', tenantId)
			.where('n.retiredAt', 'is', null)
			.executeTakeFirst();
		if (!notice || !currentOrderNotice(notice, await dueOrders(tx, tenantId, zone, now, notice.partyId)))
			throw new ApiError(404, 'error.ws.not_found');
		return { partyId: notice.partyId };
	});
}
