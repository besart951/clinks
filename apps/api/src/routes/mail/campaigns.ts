import type { RouteDeps } from '../../composition/index.ts';
import * as newsletter from '@clinks/contracts/newsletter';
import { done, idParams as params, body, json, route, type Router } from '../helpers.ts';

export function registerCampaignRoutes(me: Router, { campaigns, caller }: RouteDeps<'campaigns' | 'caller'>) {
	me.openapi(
		route(
			{
				method: 'get',
				path: '/mail/campaigns/{id}/audience',
				tags: ['newsletter'],
				request: { params },
				responses: { 200: json(newsletter.audienceDto) },
			},
			true,
		),
		async (c) => c.json(await campaigns.audience(c.var.claims, c.req.valid('param').id), 200),
	);

	for (const step of ['review', 'withdraw', 'approve'] as const)
		me.openapi(
			route(
				{
					method: 'post',
					path: `/mail/campaigns/{id}/${step}`,
					tags: ['newsletter'],
					request: { params },
					responses: done,
				},
				true,
			),
			async (c) => {
				await campaigns[step](c.var.claims, c.req.valid('param').id, caller(c));
				return c.body(null, 204);
			},
		);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/mail/campaigns/{id}/schedule',
				tags: ['newsletter'],
				request: { params, ...body(newsletter.scheduleInput) },
				responses: done,
			},
			true,
		),
		async (c) => {
			await campaigns.schedule(c.var.claims, c.req.valid('param').id, c.req.valid('json').at, caller(c));
			return c.body(null, 204);
		},
	);

	me.openapi(
		route(
			{ method: 'post', path: '/mail/campaigns/{id}/test', tags: ['newsletter'], request: { params }, responses: done },
			true,
		),
		async (c) => {
			await campaigns.test(c.var.claims, c.req.valid('param').id);
			return c.body(null, 204);
		},
	);
}
