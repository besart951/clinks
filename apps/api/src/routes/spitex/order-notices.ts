import { z } from 'zod';
import type { RouteDeps } from '../../composition/index.ts';
import { json, route, type Router } from '../helpers.ts';

export function registerOrderNoticeRoutes(me: Router, { orderNoticeTarget }: RouteDeps<'orderNoticeTarget'>) {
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
		async (c) => c.json(await orderNoticeTarget(c.var.claims, c.req.valid('param').id), 200),
	);
}
