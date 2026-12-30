import type { RouteDeps } from '../../composition/index.ts';
import { z } from 'zod';
import {
	catalogContext,
	catalogQuery,
	catalogItemParam,
	catalogPage,
	catalogDetail,
} from '@clinks/contracts/media-catalog';
import { route, json, type Router } from '../helpers.ts';
export function registerMediaCatalog(app: Router, { catalog, caller }: RouteDeps<'catalog' | 'caller'>) {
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
			return c.json(await catalog.page(ctx, caller(c), query), 200);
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
			return c.json(await catalog.detail(ctx, caller(c), kind, id), 200);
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
			return c.body(await catalog.poster(ctx, caller(c), ctx.id), 200, {
				'Content-Type': 'image/jpeg',
				'X-Content-Type-Options': 'nosniff',
			});
		},
	);
}
