import { mergePartiesInput, mergePartiesResponse } from '@clinks/contracts/parties';
import { body, json, route, type RouteDeps, type Router } from './helpers.ts';

/** Party directory endpoints that operate across modules atomically (such as duplicate merges). */
export function registerPartyRoutes(me: Router, { parties, caller }: RouteDeps) {
	me.openapi(
		route(
			{
				method: 'post',
				path: '/parties/merge',
				tags: ['parties'],
				request: body(mergePartiesInput),
				responses: { 200: json(mergePartiesResponse) },
			},
			true,
		),
		async (c) => c.json(await parties.merge(c.var.claims, c.req.valid('json'), caller(c)), 200),
	);
}
