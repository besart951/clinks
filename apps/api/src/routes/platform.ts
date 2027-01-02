import {
	platformCreatedTenant,
	platformCreateTenantRequest,
	platformTenantEntitlementsUpdate,
	platformTenantOverview,
	tenantDto,
} from '@clinks/contracts/account/tenant';
import { z } from 'zod';
import type { RouteDeps } from '../composition/index.ts';
import { body, json, route, type Router } from './helpers.ts';

/** Platform administration routes restricted to super administrators. */
export function registerPlatformRoutes(
	me: Router,
	{ platformTenants, caller }: RouteDeps<'platformTenants' | 'caller'>,
) {
	me.openapi(
		route(
			{
				method: 'get',
				path: '/platform/tenants',
				tags: ['platform'],
				responses: { 200: json(z.array(platformTenantOverview)) },
			},
			true,
		),
		async (c) => c.json(await platformTenants.list(c.var.claims), 200),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/platform/tenants',
				tags: ['platform'],
				request: body(platformCreateTenantRequest),
				responses: { 201: json(platformCreatedTenant) },
			},
			true,
		),
		async (c) => c.json(await platformTenants.create(c.var.claims, c.req.valid('json'), caller(c)), 201),
	);

	me.openapi(
		route(
			{
				method: 'patch',
				path: '/platform/tenants/{id}/entitlements',
				tags: ['platform'],
				request: {
					params: z.object({ id: z.uuid() }),
					...body(platformTenantEntitlementsUpdate),
				},
				responses: { 200: json(tenantDto) },
			},
			true,
		),
		async (c) =>
			c.json(
				await platformTenants.updateEntitlements(c.var.claims, c.req.valid('param').id, c.req.valid('json'), caller(c)),
				200,
			),
	);
}
