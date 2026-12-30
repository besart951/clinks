import type { RouteDeps } from '../../composition/index.ts';
import { z } from 'zod';
import * as api from '@clinks/contracts/booking';
import { body, empty, json, route, type Router } from '../helpers.ts';

const tags = ['booking'];
const paramId = z.object({ id: z.uuid() });
export function registerBookingInboxRoutes(me: Router, { bookingInbox, caller }: RouteDeps<'bookingInbox' | 'caller'>) {
	me.openapi(
		route(
			{ method: 'get', path: '/booking/inbox', tags, responses: { 200: json(z.array(api.bookingInboxItem)) } },
			true,
		),
		async (c) => {
			return c.json(await bookingInbox.inbox(c.var.claims), 200);
		},
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/booking/inbox/{id}/approve',
				tags,
				request: { params: paramId, ...body(api.inboxDecision) },
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await bookingInbox.decide(c.var.claims, caller(c), c.req.valid('param').id, true, c.req.valid('json').note);
			return c.body(null, 204);
		},
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/booking/inbox/{id}/decline',
				tags,
				request: { params: paramId, ...body(api.inboxDecision) },
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await bookingInbox.decide(c.var.claims, caller(c), c.req.valid('param').id, false, c.req.valid('json').note);
			return c.body(null, 204);
		},
	);
}
