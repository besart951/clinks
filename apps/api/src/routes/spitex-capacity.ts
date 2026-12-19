import { capacityQuery, capacityPlan, saveWindowsInput } from '@clinks/contracts/spitex-capacity';
import { capacityWeek } from '../services/spitex-capacity.ts';
import { route, body, json, type RouteDeps, type Router } from './helpers.ts';

export function registerCapacityRoutes(me: Router, { services, caller }: RouteDeps) {
	const path = '/spitex/capacity',
		tags = ['spitex'];
	const responses = { 200: json(capacityPlan) };
	me.openapi(route({ method: 'get', path, tags, request: { query: capacityQuery }, responses }, true), async (c) =>
		c.json(await capacityWeek(services, c.var.claims, c.req.valid('query'), caller(c)), 200),
	);
	me.openapi(route({ method: 'put', path, tags, request: body(saveWindowsInput), responses }, true), async (c) =>
		c.json(await capacityWeek(services, c.var.claims, c.req.valid('json'), caller(c)), 200),
	);
}
