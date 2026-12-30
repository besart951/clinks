import type { RouteDeps } from '../../composition/index.ts';
import { z } from 'zod';
import * as api from '@clinks/contracts/booking';
import { body, empty, json, route, type Router } from '../helpers.ts';

const tags = ['booking'];
const paramToken = z.object({ token: z.string().min(20).max(128) });
export function registerAppointmentRoutes(app: Router, { appointments, caller }: RouteDeps<'appointments' | 'caller'>) {
	app.openapi(
		route({
			method: 'get',
			path: '/public/booking/manage/{token}',
			tags,
			request: { params: paramToken },
			responses: { 200: json(api.manageView) },
		}),
		async (c) => {
			return c.json(await appointments.manage(c.req.valid('param').token, caller(c)), 200);
		},
	);
	app.openapi(
		route({
			method: 'post',
			path: '/public/booking/manage/{token}/cancel',
			tags,
			request: { params: paramToken, ...body(api.cancelInput) },
			responses: { 204: empty() },
		}),
		async (c) => {
			await appointments.cancel(c.req.valid('param').token, caller(c), c.req.valid('json').appointmentId);
			return c.body(null, 204);
		},
	);
	app.openapi(
		route({
			method: 'post',
			path: '/public/booking/manage/{token}/reschedule',
			tags,
			request: { params: paramToken, ...body(api.rescheduleInput) },
			responses: { 204: empty() },
		}),
		async (c) => {
			await appointments.reschedule(
				c.req.valid('param').token,
				caller(c),
				c.req.valid('json').appointmentId,
				c.req.valid('json').slot,
			);
			return c.body(null, 204);
		},
	);
}
