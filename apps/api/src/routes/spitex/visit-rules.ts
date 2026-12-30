import { visitRuleChange, visitRuleResult } from '@clinks/contracts/visit-rules';
import type { RouteDeps } from '../../composition/index.ts';
import { z } from 'zod';
import { body, json, route, type Router } from '../helpers.ts';

export function registerVisitRuleRoutes(me: Router, { saveVisitRule, caller }: RouteDeps<'saveVisitRule' | 'caller'>) {
	me.openapi(
		route(
			{
				method: 'post',
				path: '/spitex/needs/{id}/rules',
				tags: ['spitex'],
				request: { params: z.object({ id: z.uuid() }), ...body(visitRuleChange) },
				responses: { 200: json(visitRuleResult) },
			},
			true,
		),
		async (c) =>
			c.json(await saveVisitRule(c.var.claims, c.req.valid('param').id, c.req.valid('json'), caller(c)), 200),
	);
}
