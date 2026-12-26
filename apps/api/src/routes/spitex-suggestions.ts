import { visitRuleChange, visitRuleResult } from '@clinks/contracts/visit-rules';
import { saveVisitRule } from '../services/visit-rules.ts';
import { z } from 'zod';
import { suggestionList, assignSuggestionInput, assignedVisit } from '@clinks/contracts/spitex-suggestions';
import { visitSuggestions, assignSuggestion } from '../services/spitex-suggestions.ts';
import { route, body, json, type RouteDeps, type Router } from './helpers.ts';

export function registerSuggestionRoutes(me: Router, { services, caller }: RouteDeps) {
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
			c.json(await saveVisitRule(services, c.var.claims, c.req.valid('param').id, c.req.valid('json'), caller(c)), 200),
	);
	me.openapi(
		route({ method: 'get', path, tags, request: { params }, responses: { 200: json(suggestionList) } }, true),
		async (c) => c.json(await visitSuggestions(services, c.var.claims, c.req.valid('param').id), 200),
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
			c.json(
				await assignSuggestion(services, c.var.claims, c.req.valid('param').id, c.req.valid('json'), caller(c)),
				200,
			),
	);
}
