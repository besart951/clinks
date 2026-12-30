import { defaultClientStatus } from '@clinks/domain/client-status';
import { orderNoticeKey, plansOrders, renewalDue } from '@clinks/domain/order-notice';
import { calendarDateIn } from '@clinks/domain/zoned-day';
import type { OrderNoticeRepository } from '../../data/spitex/order-notices.ts';
import type { TableRequest } from '../../data/database.ts';
import type { RequestContext } from '../../data/repository.ts';
import { allowedCaller, mockError } from '../repository.ts';

export function demoOrderNotices(db: TableRequest, context: RequestContext): OrderNoticeRepository {
	return {
		target: (id) =>
			db.request(() => {
				const { tenantId, actorId } = allowedCaller(context, 'spitex.read');
				if (!plansOrders({ booked: (m) => context.booked(m), grants: (p) => context.can(p) }))
					throw mockError(context, 'forbidden', 'error.forbidden');
				const notice = db
					.table('notifications')
					.find(
						(n) => n.id === id && n.tenantId === tenantId && n.userId === actorId && n.message.key === orderNoticeKey,
					);
				// The standalone demo has no server ledger. Its synthetic fixtures carry the order reference.
				const ref = notice?.href.startsWith('/notifications?order=')
					? notice.href.slice('/notifications?order='.length)
					: null;
				const orders = db.table('careOrders').filter((o) => o.tenantId === tenantId);
				const order = orders.find((o) => o.id === ref);
				const zone = db.table('tenants').find((t) => t.id === tenantId)?.timeZone;
				if (
					!order ||
					!zone ||
					!db.table('parties').some((p) => p.tenantId === tenantId && p.id === order.partyId && !p.archived) ||
					!db
						.table('partyRoles')
						.some(
							(r) =>
								r.tenantId === tenantId &&
								r.partyId === order.partyId &&
								r.role === 'client' &&
								(r.status ?? defaultClientStatus) === 'active',
						) ||
					renewalDue(orders, order.partyId, calendarDateIn(new Date().toISOString(), zone))?.id !== order.id
				)
					throw mockError(context, 'not_found', 'error.ws.not_found');
				return { partyId: order.partyId };
			}),
	};
}
