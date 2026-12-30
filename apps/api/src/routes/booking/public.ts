import type { RouteDeps } from '../../composition/index.ts';
import { z } from 'zod';
import * as api from '@clinks/contracts/booking';
import { body, json, route, type Router } from '../helpers.ts';

const tags = ['booking'];
const paramSlug = z.object({ slugOrToken: z.string().min(1).max(128) }),
	paramHold = paramSlug.extend({ holdId: z.uuid() });

export function registerPublicBookingRoutes(
	app: Router,
	{ bookingCatalog, reservations, caller }: RouteDeps<'bookingCatalog' | 'reservations' | 'caller'>,
) {
	app.openapi(
		route({
			method: 'get',
			path: '/public/booking/{slugOrToken}',
			tags,
			request: { params: paramSlug },
			responses: { 200: json(api.publicBooking) },
		}),
		async (c) => {
			return c.json(await bookingCatalog.publicPage(c.req.valid('param').slugOrToken, caller(c)), 200);
		},
	);
	app.openapi(
		route({
			method: 'get',
			path: '/public/booking/{slugOrToken}/availability',
			tags,
			request: { params: paramSlug, query: api.availabilityQuery },
			responses: { 200: json(api.monthAvailability) },
		}),
		async (c) => {
			return c.json(await bookingCatalog.month(c.req.valid('param').slugOrToken, caller(c), c.req.valid('query')), 200);
		},
	);
	app.openapi(
		route({
			method: 'post',
			path: '/public/booking/{slugOrToken}/series-preview',
			tags,
			request: { params: paramSlug, ...body(api.seriesInput) },
			responses: { 200: json(api.seriesView) },
		}),
		async (c) => {
			return c.json(await bookingCatalog.series(c.req.valid('param').slugOrToken, caller(c), c.req.valid('json')), 200);
		},
	);
	app.openapi(
		route({
			method: 'post',
			path: '/public/booking/{slugOrToken}/holds',
			tags,
			request: { params: paramSlug, ...body(api.holdInput) },
			responses: { 201: json(api.holdResponse) },
		}),
		async (c) => {
			return c.json(
				await reservations.createHold(c.req.valid('param').slugOrToken, caller(c), c.req.valid('json')),
				201,
			);
		},
	);
	app.openapi(
		route({
			method: 'post',
			path: '/public/booking/{slugOrToken}/holds/{holdId}/resend',
			tags,
			request: { params: paramHold },
			responses: { 200: json(api.holdResponse) },
		}),
		async (c) => {
			return c.json(
				await reservations.resend(c.req.valid('param').slugOrToken, caller(c), c.req.valid('param').holdId),
				200,
			);
		},
	);
	app.openapi(
		route({
			method: 'post',
			path: '/public/booking/{slugOrToken}/holds/{holdId}/confirm',
			tags,
			request: { params: paramHold, ...body(api.confirmInput) },
			responses: { 200: json(api.confirmedBooking) },
		}),
		async (c) => {
			return c.json(
				await reservations.confirm(
					c.req.valid('param').slugOrToken,
					caller(c),
					c.req.valid('param').holdId,
					c.req.valid('json').code,
				),
				200,
			);
		},
	);
}
