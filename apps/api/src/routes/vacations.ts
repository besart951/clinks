import { vacationCommand, vacationResult } from '@clinks/contracts/vacations';
import type { RouteDeps } from '../composition/index.ts';
import { body, json, route, type Router } from './helpers.ts';

export function registerVacations(me: Router, { decideVacation, caller }: RouteDeps<'decideVacation' | 'caller'>) {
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
		async (c) => c.json(await decideVacation(c.var.claims, c.req.valid('json'), caller(c)), 200),
	);
}
