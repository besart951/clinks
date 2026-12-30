import * as contract from '@clinks/contracts/account/phones';
import { z } from 'zod';
import { body, empty, json, route, type Router } from '../helpers.ts';
import type { RouteDeps } from '../../composition/index.ts';

export function registerPhoneRoutes(me: Router, { phones, caller }: RouteDeps<'phones' | 'caller'>) {
	me.openapi(
		route(
			{ method: 'get', path: '/me/phones', tags: ['account'], responses: { 200: json(contract.phoneStatus) } },
			true,
		),
		async (c) => c.json(await phones.status(c.var.claims), 200),
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/me/phones/start',
				request: body(contract.phonePairStart),
				tags: ['account'],
				responses: { 200: json(contract.phoneLink) },
			},
			true,
		),
		async (c) => c.json(await phones.start(c.var.claims, c.req.valid('json')), 200),
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/me/phones/pair',
				request: body(contract.phonePair),
				tags: ['account'],
				responses: { 200: json(contract.pendingPhone) },
			},
			true,
		),
		async (c) => c.json(await phones.pair(c.var.claims, c.req.valid('json')), 200),
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/me/phones/confirm',
				request: body(contract.phoneConfirmation),
				tags: ['account'],
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await phones.confirm(c.var.claims, c.req.valid('json'), caller(c));
			return c.body(null, 204);
		},
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/me/phones/answer',
				request: body(contract.phoneDecision),
				tags: ['account'],
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await phones.answer(c.var.claims, c.req.valid('json'), caller(c));
			return c.body(null, 204);
		},
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/me/phones/revoke',
				request: body(z.object({ id: z.uuid() })),
				tags: ['account'],
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await phones.revoke(c.var.claims, c.req.valid('json').id, caller(c));
			return c.body(null, 204);
		},
	);
}
