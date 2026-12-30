import { reserveDecisionInput, reserveSaveInput, reserveView } from '@clinks/contracts/spitex-reserve';
import { z } from 'zod';
import type { RouteDeps } from '../../composition/index.ts';
import { body, json, route, type Router } from '../helpers.ts';

export function registerReserveRoutes(me: Router, { visitReserve, caller }: RouteDeps<'visitReserve' | 'caller'>) {
	const path = '/spitex/visits/{id}/reserve' as const,
		params = z.object({ id: z.uuid() }),
		tags = ['spitex'];
	const responses = { 200: json(reserveView) };
	me.openapi(route({ method: 'get', path, tags, request: { params }, responses }, true), async (c) =>
		c.json(await visitReserve(c.var.claims, c.req.valid('param').id, caller(c)), 200),
	);
	me.openapi(
		route({ method: 'put', path, tags, request: { params, ...body(reserveSaveInput) }, responses }, true),
		async (c) =>
			c.json(
				await visitReserve(c.var.claims, c.req.valid('param').id, caller(c), {
					action: 'save',
					...c.req.valid('json'),
				}),
				200,
			),
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: `${path}/claim`,
				tags,
				request: { params, ...body(reserveDecisionInput.pick({ revision: true })) },
				responses,
			},
			true,
		),
		async (c) =>
			c.json(
				await visitReserve(c.var.claims, c.req.valid('param').id, caller(c), {
					action: 'claim',
					userId: c.var.claims.sub,
					revision: c.req.valid('json').revision,
				}),
				200,
			),
	);
	for (const action of ['decline', 'confirm'] as const)
		me.openapi(
			route(
				{
					method: 'post',
					path: `${path}/${action}`,
					tags,
					request: { params, ...body(reserveDecisionInput) },
					responses,
				},
				true,
			),
			async (c) =>
				c.json(
					await visitReserve(c.var.claims, c.req.valid('param').id, caller(c), {
						action,
						...c.req.valid('json'),
					}),
					200,
				),
		);
}
