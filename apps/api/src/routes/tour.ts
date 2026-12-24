import {
	ensuredWeek,
	tourQuery,
	availability,
	placement,
	dropCommand,
	planCommand,
	planResult,
} from '@clinks/contracts/tour';
import { ensureTourWeek, tourSlots, assignTour, revisePlan } from '../services/tour.ts';
import { route, body, json, type RouteDeps, type Router } from './helpers.ts';
export function registerTourRoutes(me: Router, { services, caller }: RouteDeps) {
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
		async (c) => c.json(await ensureTourWeek(services, c.var.claims, c.req.valid('json').date), 200),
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
		async (c) => c.json(await tourSlots(services, c.var.claims, c.req.valid('query').date), 200),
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
		async (c) => c.json(await assignTour(services, c.var.claims, c.req.valid('json'), caller(c)), 200),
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
		async (c) => c.json(await revisePlan(services, c.var.claims, c.req.valid('json'), caller(c)), 200),
	);
}
