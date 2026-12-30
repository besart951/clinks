import type { RouteDeps } from '../../composition/index.ts';
import { z } from 'zod';
import { mediaScope } from '@clinks/contracts/media';
import {
	offerCatalog,
	offerManagement,
	offerSubscription,
	offerPause,
	offerWrite,
} from '@clinks/contracts/media-offers';
import { route, json, body, type Router } from '../helpers.ts';
export function registerMediaOfferRoutes(app: Router, me: Router, { offers, caller }: RouteDeps<'offers' | 'caller'>) {
	const tags = ['media'],
		path = '/media/{scope}/offers',
		params = z.object({ scope: mediaScope }),
		responses = { 200: json(offerManagement) };
	me.openapi(route({ method: 'get', path, tags, request: { params }, responses }, true), async (c) => {
		const { scope } = c.req.valid('param');
		c.header('Cache-Control', 'private, no-store');
		return c.json(await offers.overview(c.var.claims, scope), 200);
	});
	me.openapi(
		route({ method: 'put', path, tags, request: { params, ...body(offerWrite) }, responses }, true),
		async (c) => {
			const { scope } = c.req.valid('param'),
				input = c.req.valid('json');
			return c.json(await offers.save(c.var.claims, scope, input, caller(c)), 200);
		},
	);
	me.openapi(
		route(
			{ method: 'put', path: path + '/subscription', tags, request: { params, ...body(offerSubscription) }, responses },
			true,
		),
		async (c) => {
			const { scope } = c.req.valid('param'),
				input = c.req.valid('json');
			return c.json(await offers.subscription(c.var.claims, scope, input, caller(c)), 200);
		},
	);
	me.openapi(
		route({ method: 'put', path: path + '/pause', tags, request: { params, ...body(offerPause) }, responses }, true),
		async (c) => {
			const { scope } = c.req.valid('param'),
				input = c.req.valid('json');
			return c.json(await offers.pause(c.var.claims, scope, input, caller(c)), 200);
		},
	);
	app.openapi(
		route({
			method: 'get',
			path: '/public/media/{tenantId}/{scope}/offers',
			tags,
			request: { params: params.extend({ tenantId: z.uuid() }) },
			responses: { 200: json(offerCatalog) },
		}),
		async (c) => {
			const ctx = c.req.valid('param');
			c.header('Cache-Control', 'private, no-store');
			return c.json(await offers.catalog(ctx), 200);
		},
	);
}
