import * as contract from '@clinks/contracts/account/team';
import { z } from 'zod';
import { body, empty, json, route, type Router } from '../helpers.ts';
import type { RouteDeps } from '../../composition/index.ts';

export function registerTeamRoutes(
	me: Router,
	{ team, roles, members, caller }: RouteDeps<'team' | 'roles' | 'members' | 'caller'>,
) {
	me.openapi(
		route(
			{ method: 'get', path: '/tenant/team', tags: ['tenants'], responses: { 200: json(contract.teamResponse) } },
			true,
		),
		async (c) => c.json(await team.list(c.var.claims), 200),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/tenant/roles',
				tags: ['tenants'],
				request: body(contract.roleUpdate),
				responses: { 200: json(z.object({ id: z.uuid() })) },
			},
			true,
		),
		async (c) => c.json(await roles.save(c.var.claims, c.req.valid('json'), caller(c)), 200),
	);

	me.openapi(
		route(
			{
				method: 'delete',
				path: '/tenant/roles/{id}',
				tags: ['tenants'],
				request: { params: z.object({ id: z.uuid() }) },
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await roles.remove(c.var.claims, c.req.valid('param').id, caller(c));
			return c.body(null, 204);
		},
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/tenant/roles/{id}/reset',
				tags: ['tenants'],
				request: { params: z.object({ id: z.uuid() }) },
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await roles.reset(c.var.claims, c.req.valid('param').id, caller(c));
			return c.body(null, 204);
		},
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/tenant/members/{id}',
				tags: ['tenants'],
				request: { params: z.object({ id: z.uuid() }), ...body(contract.memberUpdate) },
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await members.update(c.var.claims, c.req.valid('param').id, c.req.valid('json'), caller(c));
			return c.body(null, 204);
		},
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/tenant/members/{id}/sign-out',
				tags: ['tenants'],
				request: { params: z.object({ id: z.uuid() }) },
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await members.signOut(c.var.claims, c.req.valid('param').id, caller(c));
			return c.body(null, 204);
		},
	);
}
