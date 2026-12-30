import type { NotificationId, PartyId } from '@clinks/domain/ids';
import type { ApiRequests } from '../http.ts';

export interface OrderNoticeRepository {
	target(id: NotificationId): Promise<{ partyId: PartyId }>;
}

export function remoteOrderNotices(api: ApiRequests): OrderNoticeRepository {
	return { target: (id) => api.request('GET', '/spitex/order-notices/' + encodeURIComponent(id)) };
}
