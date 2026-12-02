import { z } from 'zod';
import { offerCatalog } from '@clinks/contracts/media-offers';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { StoragePreferences, browserStorage } from '../platform/web-storage.ts';
import { createWebPlatform } from '../platform/web.svelte.ts';
const ctxPath = (ctx: ViewerContext) => '/public/media/' + encodeURIComponent(ctx.tenantId) + '/' + ctx.scope;
export async function publicOffers(ctx: ViewerContext) {
	const origin = import.meta.env.VITE_API_URL?.replace(/\/$/u, '');
	if (!origin) {
		const { publicDemoView } = await import('./media-catalog-demo.ts');
		const view = publicDemoView(new StoragePreferences(browserStorage()), ctx.tenantId, ctx.scope);
		return (
			(view?.sales ? view.offers : [])?.filter(
				(o) =>
					(!o.startsAt || Date.parse(o.startsAt) <= Date.now()) && (!o.endsAt || Date.parse(o.endsAt) > Date.now()),
			) ?? []
		);
	}
	const reply = await fetch(origin + ctxPath(ctx) + '/offers', {
		credentials: 'omit',
		cache: 'no-store',
		referrerPolicy: 'no-referrer',
	});
	if (!reply.ok) throw Error('unavailable');
	return offerCatalog.parse(await reply.json());
}
const checkoutResponse = z.object({ orderId: z.uuid(), url: z.url({ protocol: /^https$/ }) });
export async function startMediaCheckout(ctx: ViewerContext, viewerId: string, versionId: string) {
	const origin = import.meta.env.VITE_API_URL?.replace(/\/$/u, '');
	if (!origin) throw Error('unavailable');
	const storage = new StoragePreferences(browserStorage()),
		key = 'clinks.checkout.' + [ctx.tenantId, ctx.scope, viewerId, versionId].join('.');
	const prior = storage.read<{ id: string; created: number } | null>(key, null);
	const attempt =
		prior && Date.now() - prior.created < 15 * 60_000 ? prior : { id: crypto.randomUUID(), created: Date.now() };
	storage.write(key, attempt);
	const reply = await fetch(origin + ctxPath(ctx) + '/checkout', {
		method: 'POST',
		credentials: 'include',
		cache: 'no-store',
		referrerPolicy: 'no-referrer',
		headers: { 'Content-Type': 'application/json', 'X-Clinks-Client': 'web' },
		body: JSON.stringify({ requestId: attempt.id, versionId }),
	});
	if (!reply.ok) throw Error('unavailable');
	const order = checkoutResponse.parse(await reply.json());
	createWebPlatform().files.open(order.url, 'current-tab');
}
