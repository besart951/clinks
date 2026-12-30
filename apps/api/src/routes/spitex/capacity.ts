import { capacityPlan, capacityQuery, saveWindowsInput } from '@clinks/contracts/spitex-capacity';
import type { RouteDeps } from '../../composition/index.ts';
import { body, json, route, type Router } from '../helpers.ts';

export function registerCapacityRoutes(me: Router, { capacityWeek, caller }: RouteDeps<'capacityWeek' | 'caller'>) {
	const path = '/spitex/capacity',
		tags = ['spitex'];
	const responses = { 200: json(capacityPlan) };
	me.openapi(route({ method: 'get', path, tags, request: { query: capacityQuery }, responses }, true), async (c) =>
		c.json(await capacityWeek(c.var.claims, c.req.valid('query'), caller(c)), 200),
	);
	me.openapi(route({ method: 'put', path, tags, request: body(saveWindowsInput), responses }, true), async (c) =>
		c.json(await capacityWeek(c.var.claims, c.req.valid('json'), caller(c)), 200),
	);
}
