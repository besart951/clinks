import { offerCatalog } from '@clinks/contracts/media-offers';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import type { Preferences } from '../../platform/types.ts';
import type { Checkout } from './orders.ts';
const ctxPath = (ctx: ViewerContext) => '/public/media/' + encodeURIComponent(ctx.tenantId) + '/' + ctx.scope;
export async function remoteOffers(origin: string, ctx: ViewerContext) {
	const reply = await fetch(origin + ctxPath(ctx) + '/offers', {
		credentials: 'omit',
		cache: 'no-store',
		referrerPolicy: 'no-referrer',
	});
	if (!reply.ok) throw Error('unavailable');
	return offerCatalog.parse(await reply.json());
}
export function checkoutPrefix(tenantId: string, scope: string, viewerId: string) {
	return 'clinks.checkout.' + [tenantId, scope, viewerId].join('.') + '.';
}

/** An interrupted checkout can be retried for the same offer within fifteen minutes. */
export async function checkoutOffer(
	orders: Checkout,
	storage: Pick<Preferences, 'read' | 'write'>,
	ctx: ViewerContext,
	viewerId: string,
	versionId: string,
	now: number,
) {
	const key = checkoutPrefix(ctx.tenantId, ctx.scope, viewerId) + versionId;
	const prior = storage.read<{ id: string; created: number } | null>(key, null);
	const attempt =
		prior && prior.created <= now && now - prior.created < 15 * 60_000
			? prior
			: { id: crypto.randomUUID(), created: now };
	storage.write(key, attempt);
	return orders.checkout(versionId, attempt.id);
}
