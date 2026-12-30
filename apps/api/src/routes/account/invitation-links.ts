import * as contract from '@clinks/contracts/account/invitations';
import { z } from 'zod';
import { body, json, route, type Router } from '../helpers.ts';
import type { RouteDeps } from '../../composition/index.ts';

export function registerInvitationLinkRoutes(
	app: Router,
	{ invitationLinks, caller, deliver, claims }: RouteDeps<'invitationLinks' | 'caller' | 'deliver' | 'claims'>,
) {
	const invitationToken = z.object({ token: z.string().min(20).max(200) });

	app.openapi(
		route({
			method: 'get',
			path: '/invitations/{token}',
			tags: ['tenants'],
			request: { params: invitationToken },
			responses: { 200: json(contract.invitationDetailsResponse) },
		}),
		async (c) => c.json(await invitationLinks.invitationDetails(c.req.valid('param').token), 200),
	);

	app.openapi(
		route({
			method: 'post',
			path: '/invitations/{token}/accept',
			tags: ['tenants'],
			request: { params: invitationToken, ...body(contract.acceptInvitationRequest) },
			responses: { 200: json(contract.acceptInvitationResponse) },
		}),
		async (c) => {
			const result = await invitationLinks.acceptInvitation(
				c.req.valid('param').token,
				c.req.valid('json'),
				await claims(c),
				caller(c),
			);
			return c.json(
				{ tenantId: result.tenantId, session: result.session ? deliver(c, result.session) : undefined },
				200,
			);
		},
	);
}
