import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { checkoutLink, type MediaOrderView } from '@clinks/contracts/media-orders';
import type { PublicLanguage } from '../public-language.ts';
import { ApiClient } from '../api-client.ts';

export interface OrderHistory {
	list(): Promise<MediaOrderView[]>;
	cancel: ((id: string) => Promise<void>) | null;
}
export interface Checkout {
	checkout(versionId: string, requestId: string): Promise<{ url: string }>;
}

export function remoteMediaOrders(origin: string, ctx: ViewerContext, lang: PublicLanguage): OrderHistory & Checkout {
	const base = '/public/media/' + encodeURIComponent(ctx.tenantId) + '/' + ctx.scope;
	const api = new ApiClient(origin, lang.locale, lang.t);
	return {
		list: () => api.request<MediaOrderView[]>('GET', base + '/orders'),
		cancel: (id: string) => api.request<void>('POST', base + '/orders/' + encodeURIComponent(id) + '/cancel'),
		checkout: async (versionId: string, requestId: string) =>
			checkoutLink.parse(await api.request('POST', base + '/checkout', { versionId, requestId })),
	};
}
