import {
	availability,
	dropCommand,
	ensuredWeek,
	placement,
	planCommand,
	planResult,
	tourQuery,
} from '@clinks/contracts/tour';
import type { RouteDeps } from '../../composition/index.ts';
import { body, json, route, type Router } from '../helpers.ts';
export function registerTourRoutes(
	me: Router,
	{
		ensureTourWeek,
		tourSlots,
		assignTour,
		revisePlan,
		caller,
	}: RouteDeps<'ensureTourWeek' | 'tourSlots' | 'assignTour' | 'revisePlan' | 'caller'>,
) {
	const tags = ['spitex'];
	me.openapi(
		route(
			{
				method: 'post',
				path: '/spitex/tour/week',
				tags,
				request: body(tourQuery),
				responses: { 200: json(ensuredWeek) },
			},
			true,
		),
		async (c) => c.json(await ensureTourWeek(c.var.claims, c.req.valid('json').date), 200),
	);
	me.openapi(
		route(
			{
				method: 'get',
				path: '/spitex/tour/slots',
				tags,
				request: { query: tourQuery },
				responses: { 200: json(availability) },
			},
			true,
		),
		async (c) => c.json(await tourSlots(c.var.claims, c.req.valid('query').date), 200),
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/spitex/tour/assign',
				tags,
				request: body(dropCommand),
				responses: { 200: json(placement) },
			},
			true,
		),
		async (c) => c.json(await assignTour(c.var.claims, c.req.valid('json'), caller(c)), 200),
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/spitex/tour/plan',
				tags,
				request: body(planCommand),
				responses: { 200: json(planResult) },
			},
			true,
		),
		async (c) => c.json(await revisePlan(c.var.claims, c.req.valid('json'), caller(c)), 200),
	);
}
