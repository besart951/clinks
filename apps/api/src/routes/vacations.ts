import { vacationCommand, vacationResult } from '@clinks/contracts/vacations';
import { decideVacation } from '../services/vacations.ts';
import { route, body, json, type Router, type RouteDeps } from './helpers.ts';

export function registerVacations(me: Router, { services, caller }: RouteDeps) {
	me.openapi(
		route(
			{
				method: 'post',
				path: '/time/vacations',
				tags: ['time'],
				request: body(vacationCommand),
				responses: { 200: json(vacationResult) },
			},
			true,
		),
		async (c) => c.json(await decideVacation(services, c.var.claims, c.req.valid('json'), caller(c)), 200),
	);
}
