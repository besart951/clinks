import * as invitationsContract from '@clinks/contracts/account/invitations';
import * as tenantContract from '@clinks/contracts/account/tenant';
import { z } from 'zod';
import { body, empty, json, route, type Router } from '../helpers.ts';
import type { RouteDeps } from '../../composition/index.ts';

export function registerTenantRoutes(
	me: Router,
	{ onboarding, invitations, caller }: RouteDeps<'onboarding' | 'invitations' | 'caller'>,
) {
	me.openapi(
		route(
			{
				method: 'post',
				path: '/tenants',
				tags: ['tenants'],
				request: body(tenantContract.createTenantRequest),
				responses: { 201: json(z.object({ tenantId: z.uuid() })) },
			},
			true,
		),
		async (c) => c.json(await onboarding.create(c.var.claims, c.req.valid('json'), caller(c)), 201),
	);

	me.openapi(
		route(
			{
				method: 'get',
				path: '/tenant/invitations',
				tags: ['tenants'],
				responses: { 200: json(z.array(invitationsContract.invitationDto)) },
			},
			true,
		),
		async (c) => c.json(await invitations.invitations(c.var.claims), 200),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/tenant/invitations',
				tags: ['tenants'],
				request: body(invitationsContract.inviteRequest),
				responses: { 201: json(invitationsContract.invitationDto) },
			},
			true,
		),
		async (c) => c.json(await invitations.invite(c.var.claims, c.req.valid('json'), caller(c)), 201),
	);

	me.openapi(
		route(
			{
				method: 'delete',
				path: '/tenant/invitations/{id}',
				tags: ['tenants'],
				request: { params: z.object({ id: z.uuid() }) },
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await invitations.revokeInvitation(c.var.claims, c.req.valid('param').id, caller(c));
			return c.body(null, 204);
		},
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/tenant/invitations/{id}/resend',
				tags: ['tenants'],
				request: { params: z.object({ id: z.uuid() }) },
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await invitations.resend(c.var.claims, c.req.valid('param').id, caller(c));
			return c.body(null, 204);
		},
	);
}
