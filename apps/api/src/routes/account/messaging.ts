import * as messagesContract from '@clinks/contracts/messaging/messages';
import * as pushContract from '@clinks/contracts/messaging/push';
import { z } from 'zod';
import { body, empty, json, route, type Router } from '../helpers.ts';
import type { RouteDeps } from '../../composition/index.ts';

export function registerMessagingRoutes(
	me: Router,
	{
		pushState,
		registerPush,
		teamMessages,
		caller,
	}: RouteDeps<'pushState' | 'registerPush' | 'teamMessages' | 'caller'>,
) {
	me.openapi(
		route(
			{ method: 'get', path: '/me/push', tags: ['account'], responses: { 200: json(pushContract.pushState) } },
			true,
		),
		async (c) => c.json(await pushState(c.var.claims), 200),
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/me/push',
				tags: ['account'],
				request: body(pushContract.pushRegistration),
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await registerPush(c.var.claims, c.req.valid('json'), caller(c));
			return c.body(null, 204);
		},
	);
	const history = { 200: json(z.array(messagesContract.teamMessage)) };
	me.openapi(
		route(
			{
				method: 'get',
				path: '/team/messages',
				tags: ['team'],
				request: { query: messagesContract.messageHistory },
				responses: history,
			},
			true,
		),
		async (c) => c.json(await teamMessages.history(c.var.claims, c.req.valid('query')), 200),
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/team/messages',
				tags: ['team'],
				request: body(messagesContract.messageInput),
				responses: history,
			},
			true,
		),
		async (c) => c.json(await teamMessages.send(c.var.claims, c.req.valid('json'), caller(c)), 200),
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/team/messages/read',
				tags: ['team'],
				request: body(z.object({ readId: z.uuid() })),
				responses: history,
			},
			true,
		),
		async (c) => c.json(await teamMessages.markRead(c.var.claims, c.req.valid('json').readId), 200),
	);
}
