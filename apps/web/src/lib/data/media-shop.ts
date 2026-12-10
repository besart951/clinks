import { offerCatalog } from '@clinks/contracts/media-offers';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { StoragePreferences, browserStorage, removePreferencePrefixes } from '../platform/web-storage.ts';
import { mediaOrdersRepository } from './media-orders.ts';
import type { PublicLanguage } from './public-booking.ts';
import { createWebPlatform } from '../platform/web.svelte.ts';
const ctxPath = (ctx: ViewerContext) => '/public/media/' + encodeURIComponent(ctx.tenantId) + '/' + ctx.scope;
export async function publicOffers(ctx: ViewerContext) {
	// Checked on the build constant itself, so a build for the API drops the demo branch.
	if (!import.meta.env.VITE_API_URL) {
		const { publicDemoView } = await import('../demo/media-catalog.ts');
		const view = publicDemoView(new StoragePreferences(browserStorage()), ctx.tenantId, ctx.scope);
		return (
			(view?.sales ? view.offers : [])?.filter(
				(o) =>
					(!o.startsAt || Date.parse(o.startsAt) <= Date.now()) && (!o.endsAt || Date.parse(o.endsAt) > Date.now()),
			) ?? []
		);
	}
	const origin = import.meta.env.VITE_API_URL.replace(/\/$/u, '');
	const reply = await fetch(origin + ctxPath(ctx) + '/offers', {
		credentials: 'omit',
		cache: 'no-store',
		referrerPolicy: 'no-referrer',
	});
	if (!reply.ok) throw Error('unavailable');
	return offerCatalog.parse(await reply.json());
}
function checkoutPrefix(tenantId: string, scope: string, viewerId: string) {
	return 'clinks.checkout.' + [tenantId, scope, viewerId].join('.') + '.';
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
	const storage = new StoragePreferences(browserStorage()),
		key = checkoutPrefix(ctx.tenantId, ctx.scope, viewerId) + versionId;
	const prior = storage.read<{ id: string; created: number } | null>(key, null);
	const attempt =
		prior && Date.now() - prior.created < 15 * 60_000 ? prior : { id: crypto.randomUUID(), created: Date.now() };
	storage.write(key, attempt);
	const orders = await mediaOrdersRepository(ctx, lang);
	const order = await orders.checkout(versionId, attempt.id);
	createWebPlatform().files.open(order.url, 'current-tab');
}
