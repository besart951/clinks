import { z } from 'zod';
import {
	catalogContext,
	catalogQuery,
	catalogItemParam,
	catalogPage,
	catalogDetail,
} from '@clinks/contracts/media-catalog';
import { route, json, type Router, type RouteDeps } from './helpers.ts';
import { catalogScope, publicCatalog, publicCatalogDetail, publicPosterPrefix } from '../services/media/catalog.ts';
import { readRendition } from '../services/media/stores.ts';
export function registerMediaCatalog(app: Router, { services, caller }: RouteDeps) {
	const base = '/public/media/{tenantId}/{scope}/catalog';
	const tags = ['media'];
	for (const path of ['/public/media/:tenantId/:scope/catalog', '/public/media/:tenantId/:scope/catalog/*'])
		app.use(path, async (c, next) => {
			c.header('Cache-Control', 'no-store');
			c.header('Referrer-Policy', 'no-referrer');
			await next();
		});
	app.openapi(
		route({
			method: 'get',
			path: base,
			tags,
			request: { params: catalogContext, query: catalogQuery },
			responses: { 200: json(catalogPage) },
		}),
		async (c) => {
			const ctx = c.req.valid('param'),
				query = c.req.valid('query');
			return c.json(
				await catalogScope(services, ctx, caller(c), (tx, s) =>
					publicCatalog(tx, ctx, s, query, services.config.WEB_ORIGIN),
				),
				200,
			);
		},
	);
	app.openapi(
		route({
			method: 'get',
			path: base + '/{kind}/{id}',
			tags,
			request: { params: catalogItemParam },
			responses: { 200: json(catalogDetail) },
		}),
		async (c) => {
			const { tenantId, scope, kind, id } = c.req.valid('param');
			const ctx = { tenantId, scope };
			return c.json(await catalogScope(services, ctx, caller(c), (tx) => publicCatalogDetail(tx, ctx, kind, id)), 200);
		},
	);
	app.openapi(
		route({
			method: 'get',
			path: base + '/video/{id}/poster',
			tags,
			request: { params: catalogContext.extend({ id: z.uuid() }) },
			responses: {
				200: {
					description: 'Public thumbnail',
					content: { 'image/jpeg': { schema: { type: 'string', format: 'binary' } } },
				},
			},
		}),
		async (c) => {
			const ctx = c.req.valid('param');
			const prefix = await catalogScope(services, ctx, caller(c), (tx) => publicPosterPrefix(tx, ctx, ctx.id));
			return c.body(await readRendition(services, ctx, prefix, prefix.providerRef + 'poster.jpg'), 200, {
				'Content-Type': 'image/jpeg',
				'X-Content-Type-Options': 'nosniff',
			});
		},
	);
}
