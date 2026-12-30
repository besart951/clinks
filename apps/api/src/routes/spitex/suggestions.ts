import { visitRuleChange, visitRuleResult } from '@clinks/contracts/visit-rules';
import type { RouteDeps } from '../../composition/index.ts';
import { assignSuggestionInput, assignedVisit, suggestionList } from '@clinks/contracts/spitex-suggestions';
import { z } from 'zod';
import { body, json, route, type Router } from '../helpers.ts';

export function registerSuggestionRoutes(
	me: Router,
	{
		saveVisitRule,
		visitSuggestions,
		assignSuggestion,
		caller,
	}: RouteDeps<'saveVisitRule' | 'visitSuggestions' | 'assignSuggestion' | 'caller'>,
) {
	const path = '/spitex/visits/{id}/suggestions' as const;
	const tags = ['spitex'],
		params = z.object({ id: z.uuid() });
	me.openapi(
		route(
			{
				method: 'post',
				path: '/spitex/needs/{id}/rules',
				tags,
				request: { params, ...body(visitRuleChange) },
				responses: { 200: json(visitRuleResult) },
			},
			true,
		),
		async (c) =>
			c.json(await saveVisitRule(c.var.claims, c.req.valid('param').id, c.req.valid('json'), caller(c)), 200),
	);
	me.openapi(
		route({ method: 'get', path, tags, request: { params }, responses: { 200: json(suggestionList) } }, true),
		async (c) => c.json(await visitSuggestions(c.var.claims, c.req.valid('param').id), 200),
	);
	me.openapi(
		route(
			{
				method: 'post',
				path,
				tags,
				request: { params, ...body(assignSuggestionInput) },
				responses: { 200: json(assignedVisit) },
			},
			true,
		),
		async (c) =>
			c.json(await assignSuggestion(c.var.claims, c.req.valid('param').id, c.req.valid('json'), caller(c)), 200),
	);
}
