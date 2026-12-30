import type { RouteDeps } from '../../composition/index.ts';
import { checkoutLink, mediaOrderView, startMediaCheckout } from '@clinks/contracts/media-orders';
import { viewerContext } from '@clinks/contracts/media-viewer';
import { getCookie } from 'hono/cookie';
import { z } from 'zod';
import { requireClientHeader } from '../../http/session.ts';
import { body, empty, json, route, type Router } from '../helpers.ts';
import { mediaViewerCookie } from './viewer.ts';

export function registerMediaOrders(
	app: Router,
	{
		mediaPaymentEvent,
		cancelOrder,
		listMediaOrders,
		openCheckout,
	}: RouteDeps<'mediaPaymentEvent' | 'cancelOrder' | 'listMediaOrders' | 'openCheckout'>,
) {
	const path = '/public/media/{tenantId}/{scope}/',
		tags = ['media'];
	app.openapi(
		route({
			method: 'post',
			path: path + 'checkout',
			tags,
			request: { params: viewerContext, ...body(startMediaCheckout) },
			responses: { 200: json(checkoutLink) },
		}),
		async (c) => {
			requireClientHeader(c);
			c.header('Cache-Control', 'private, no-store');
			return c.json(
				await openCheckout(c.req.valid('param'), getCookie(c, mediaViewerCookie), c.req.valid('json')),
				200,
			);
		},
	);
	app.openapi(
		route({
			method: 'get',
			path: path + 'orders',
			tags,
			request: { params: viewerContext },
			responses: { 200: json(z.array(mediaOrderView)) },
		}),
		async (c) => {
			c.header('Cache-Control', 'private, no-store');
			return c.json(await listMediaOrders(c.req.valid('param'), getCookie(c, mediaViewerCookie)), 200);
		},
	);
	app.openapi(
		route({
			method: 'post',
			path: path + 'orders/{id}/cancel',
			tags,
			request: { params: viewerContext.extend({ id: z.uuid() }) },
			responses: { 204: empty() },
		}),
		async (c) => {
			requireClientHeader(c);
			const { id, ...ctx } = c.req.valid('param');
			await cancelOrder(ctx, getCookie(c, mediaViewerCookie), id);
			return c.body(null, 204);
		},
	);
	app.post('/webhooks/media-payments', async (c) => {
		await mediaPaymentEvent(await c.req.text(), c.req.header('Stripe-Signature') ?? '');
		return c.body(null, 204);
	});
}
