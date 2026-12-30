import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { ApiError } from '../../data/api-error.ts';
import { remoteMediaOrders, type OrderHistory } from '../../data/media/orders.ts';
import type { PublicLanguage } from '../../data/public-language.ts';
import { mediaViewerRepository } from './viewer.ts';

export async function mediaOrdersRepository(ctx: ViewerContext, lang: PublicLanguage): Promise<OrderHistory> {
	const origin = import.meta.env.VITE_API_URL;
	if (origin) return remoteMediaOrders(origin, ctx, lang);
	const viewer = await mediaViewerRepository(ctx, lang);
	return {
		async list() {
			if (!(await viewer.current())) throw new ApiError('unauthorized', lang.t('error.unauthorized'));
			return [];
		},
		cancel: null,
	};
}
