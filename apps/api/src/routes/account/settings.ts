import * as profileContract from '@clinks/contracts/account/profile';
import * as storageContract from '@clinks/contracts/account/storage';
import * as tenantContract from '@clinks/contracts/account/tenant';
import { body, empty, json, route, type Router } from '../helpers.ts';
import type { RouteDeps } from '../../composition/index.ts';

export function registerSettingsRoutes(
	me: Router,
	{ settings, storage, caller }: RouteDeps<'settings' | 'storage' | 'caller'>,
) {
	me.openapi(
		route(
			{
				method: 'post',
				path: '/tenant/settings',
				tags: ['tenants'],
				request: body(tenantContract.companyUpdate),
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await settings.company(c.var.claims, c.req.valid('json'), caller(c));
			return c.body(null, 204);
		},
	);

	me.openapi(
		route(
			{
				method: 'get',
				path: '/tenant/storage',
				tags: ['tenants'],
				responses: { 200: json(storageContract.storageView.nullable()) },
			},
			true,
		),
		async (c) => c.json(await storage.get(c.var.claims), 200),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/tenant/storage',
				tags: ['tenants'],
				request: body(storageContract.storageInput),
				responses: { 200: json(storageContract.storageView.nullable()) },
			},
			true,
		),
		async (c) => c.json(await storage.save(c.var.claims, c.req.valid('json'), caller(c)), 200),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/tenant/storage/test',
				tags: ['tenants'],
				responses: { 200: json(storageContract.storageCheck) },
			},
			true,
		),
		async (c) => c.json(await storage.test(c.var.claims), 200),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/me/profile',
				tags: ['account'],
				request: body(profileContract.profileUpdate),
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await settings.profile(c.var.claims, c.req.valid('json'), caller(c));
			return c.body(null, 204);
		},
	);
}
