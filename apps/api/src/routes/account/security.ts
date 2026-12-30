import * as meContract from '@clinks/contracts/account/me';
import * as securityContract from '@clinks/contracts/account/security';
import * as signInContract from '@clinks/contracts/account/sign-in';
import { z } from 'zod';
import { body, empty, json, route, type Router } from '../helpers.ts';
import type { RouteDeps } from '../../composition/index.ts';

export function registerSecurityRoutes(
	me: Router,
	{ directory, devices, security, caller }: RouteDeps<'directory' | 'devices' | 'security' | 'caller'>,
) {
	me.openapi(
		route({ method: 'get', path: '/me', tags: ['account'], responses: { 200: json(meContract.meResponse) } }, true),
		async (c) => c.json(await directory.me(c.var.claims), 200),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/me/tenant',
				tags: ['account'],
				request: body(signInContract.switchTenantRequest),
				responses: { 200: json(signInContract.sessionResponse) },
			},
			true,
		),
		async (c) => c.json(await devices.switchTenant(c.var.claims, c.req.valid('json').tenantId), 200),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/me/password',
				tags: ['account'],
				request: body(securityContract.changePasswordRequest),
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await security.changePassword(c.var.claims, c.req.valid('json'), caller(c));
			return c.body(null, 204);
		},
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/me/two-factor/setup',
				tags: ['account'],
				responses: { 200: json(securityContract.twoFactorSetupResponse) },
			},
			true,
		),
		async (c) => c.json(await security.setUpTwoFactor(c.var.claims), 200),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/me/two-factor/enable',
				tags: ['account'],
				request: body(securityContract.twoFactorCodeRequest),
				responses: { 200: json(securityContract.recoveryCodesResponse) },
			},
			true,
		),
		async (c) => c.json(await security.enableTwoFactor(c.var.claims, c.req.valid('json').code, caller(c)), 200),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/me/two-factor/disable',
				tags: ['account'],
				request: body(securityContract.disableTwoFactorRequest),
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await security.disableTwoFactor(c.var.claims, c.req.valid('json'), caller(c));
			return c.body(null, 204);
		},
	);

	me.openapi(
		route(
			{
				method: 'get',
				path: '/me/sessions',
				tags: ['account'],
				responses: { 200: json(z.array(securityContract.deviceSessionDto)) },
			},
			true,
		),
		async (c) => c.json(await devices.list(c.var.claims), 200),
	);

	me.openapi(
		route(
			{
				method: 'delete',
				path: '/me/sessions/{id}',
				tags: ['account'],
				request: { params: z.object({ id: z.uuid() }) },
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await devices.revokeFamily(c.var.claims.sub, c.req.valid('param').id);
			return c.body(null, 204);
		},
	);
}
