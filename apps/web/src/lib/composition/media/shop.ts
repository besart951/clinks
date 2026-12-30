import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { StoragePreferences, browserStorage, removePreferencePrefixes } from '../../platform/web-storage.ts';
import { createWebPlatform } from '../../platform/web.svelte.ts';
import { remoteMediaOrders } from '../../data/media/orders.ts';
import { checkoutOffer, checkoutPrefix, remoteOffers } from '../../data/media/shop.ts';
import type { PublicLanguage } from '../../data/public-language.ts';
export async function publicOffers(ctx: ViewerContext) {
	// Checked on the build constant itself, so a build for the API drops the demo branch.
	if (!import.meta.env.VITE_API_URL) {
		const { demoPublicOffers } = await import('../../demo/media/catalog.ts');

		return demoPublicOffers(new StoragePreferences(browserStorage()), ctx.tenantId, ctx.scope, Date.now());
	}
	const origin = import.meta.env.VITE_API_URL.replace(/\/$/u, '');

	return remoteOffers(origin, ctx);
}
export function forgetMediaCheckouts(tenantId: string, scope: string, viewerId: string) {
	removePreferencePrefixes(browserStorage(), [checkoutPrefix(tenantId, scope, viewerId)]);
}
export async function startMediaCheckout(
	ctx: ViewerContext,
	viewerId: string,
	versionId: string,
	lang: PublicLanguage,
) {
	const origin = import.meta.env.VITE_API_URL;
	if (!origin) throw new Error(lang.t('error.billing.unavailable'));
	const orders = remoteMediaOrders(origin, ctx, lang);
	const platform = createWebPlatform();
	const order = await checkoutOffer(orders, platform.preferences, ctx, viewerId, versionId, Date.now());
	platform.files.open(order.url, 'current-tab');
}
