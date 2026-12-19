import type { NotificationId, PartyId } from '@clinks/domain/ids';
import type { ApiClient } from './api-client.ts';

export interface OrderNoticeRepository {
	target(id: NotificationId): Promise<{ partyId: PartyId }>;
}

export function remoteOrderNotices(api: ApiClient): OrderNoticeRepository {
	return { target: (id) => api.request('GET', '/spitex/order-notices/' + encodeURIComponent(id)) };
}
