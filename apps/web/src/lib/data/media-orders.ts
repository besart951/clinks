import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { checkoutLink, type MediaOrderView } from '@clinks/contracts/media-orders';
import type { PublicLanguage } from './public-booking.ts';
import { ApiClient } from './api-client.ts';
import { MockApiError } from './database.ts';
import { mediaViewerRepository } from './media-viewer.ts';
export async function mediaOrdersRepository(ctx: ViewerContext, lang: PublicLanguage) {
	const origin = import.meta.env.VITE_API_URL;
	const base = '/public/media/' + encodeURIComponent(ctx.tenantId) + '/' + ctx.scope;
	if (origin) {
		const api = new ApiClient(origin, lang.locale, lang.t);
		return {
			list: () => api.request<MediaOrderView[]>('GET', base + '/orders'),
			cancel: (id: string) => api.request<void>('POST', base + '/orders/' + encodeURIComponent(id) + '/cancel'),
			checkout: async (versionId: string, requestId: string) =>
				checkoutLink.parse(await api.request('POST', base + '/checkout', { versionId, requestId })),
		};
	}
	const viewer = await mediaViewerRepository(ctx, lang);
	const unavailable = async (): Promise<never> => {
		throw new Error(lang.t('error.billing.unavailable'));
	};
	return {
		list: async (): Promise<MediaOrderView[]> => {
			if (!(await viewer.current())) throw new MockApiError('unauthorized', lang.t('error.unauthorized'));
			return [];
		},
		cancel: unavailable,
		checkout: unavailable,
	};
}
