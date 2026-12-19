import { z } from 'zod';
import { orderNoticeTarget } from '../services/order-notices.ts';
import { route, json, type RouteDeps, type Router } from './helpers.ts';

export function registerOrderNoticeRoutes(me: Router, { services }: RouteDeps) {
	me.openapi(
		route(
			{
				method: 'get',
				path: '/spitex/order-notices/{id}',
				tags: ['spitex'],
				request: { params: z.object({ id: z.uuid() }) },
				responses: { 200: json(z.object({ partyId: z.uuid() })) },
			},
			true,
		),
		async (c) =>
			c.json(await orderNoticeTarget(services.db, c.var.claims, c.req.valid('param').id, services.now()), 200),
	);
}
