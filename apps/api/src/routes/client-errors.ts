import type { RouteDeps } from '../composition/index.ts';
import { z } from 'zod';
import { clientErrorGroup, clientErrorReport } from '@clinks/contracts/client-errors';
import { body, empty, json, route, type Router } from './helpers.ts';

/** The web app's error log: reported by any device, read by super administrators. */
export function registerClientErrorRoutes(
	app: Router,
	me: Router,
	{ clientErrors, caller }: RouteDeps<'clientErrors' | 'caller'>,
) {
	app.openapi(
		route({
			method: 'post',
			path: '/client-errors',
			tags: ['operations'],
			request: body(clientErrorReport),
			responses: { 204: empty() },
		}),
		async (c) => {
			await clientErrors.report(c.req.valid('json'), caller(c));
			return c.body(null, 204);
		},
	);

	me.openapi(
		route(
			{
				method: 'get',
				path: '/platform/client-errors',
				tags: ['operations'],
				responses: { 200: json(z.array(clientErrorGroup)) },
			},
			true,
		),
		async (c) => c.json(await clientErrors.list(c.var.claims), 200),
	);
}
