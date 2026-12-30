import type { RouteDeps } from '../composition/index.ts';
import { mergePartiesInput, mergePartiesResponse } from '@clinks/contracts/parties';
import { filesOpenedInput, filesOpenedResponse } from '@clinks/contracts/record-access';
import { body, json, route, type Router } from './helpers.ts';

/** Party directory endpoints that operate across modules atomically (such as duplicate merges). */
export function registerPartyRoutes(
	me: Router,
	{ parties, recordAccess, caller }: RouteDeps<'parties' | 'recordAccess' | 'caller'>,
) {
	me.openapi(
		route(
			{
				method: 'post',
				path: '/parties/opened',
				tags: ['parties'],
				request: body(filesOpenedInput),
				responses: { 200: json(filesOpenedResponse) },
			},
			true,
		),
		async (c) => c.json(await recordAccess.opened(c.var.claims, c.req.valid('json'), caller(c)), 200),
	);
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
