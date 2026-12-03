import { z } from 'zod';
import { inScope } from '@clinks/db/scope';
import { mediaScope } from '@clinks/contracts/media';
import { offerCatalog, offerManagement, offerPause, offerWrite } from '@clinks/contracts/media-offers';
import { mediaPermission } from '@clinks/domain/media';
import { route, json, body, type RouteDeps, type Router } from './helpers.ts';
import { withPermission } from '../services/permissions.ts';
import { catalogOffers, manageOffers, pauseOffer, saveOffer } from '../services/media/offers.ts';
import { audit } from '../services/audit.ts';
export function registerMediaOfferRoutes(app: Router, me: Router, { services, caller }: RouteDeps) {
	const tags = ['media'],
		path = '/media/{scope}/offers',
		params = z.object({ scope: mediaScope }),
		responses = { 200: json(offerManagement) };
	me.openapi(route({ method: 'get', path, tags, request: { params }, responses }, true), async (c) => {
		const { scope } = c.req.valid('param');
		c.header('Cache-Control', 'private, no-store');
		return c.json(
			await withPermission(services.db, c.var.claims, mediaPermission(scope, 'sell'), (tx, { tenantId }) =>
				manageOffers(tx, { tenantId, scope }, services.now()),
			),
			200,
		);
	});
	me.openapi(
		route({ method: 'put', path, tags, request: { params, ...body(offerWrite) }, responses }, true),
		async (c) => {
			const { scope } = c.req.valid('param'),
				input = c.req.valid('json');
			return c.json(
				await withPermission(
					services.db,
					c.var.claims,
					mediaPermission(scope, 'sell'),
					async (tx, { tenantId, userId }) => {
						const created = await saveOffer(tx, { tenantId, scope }, input, services.now());
						if (created)
							await audit(
								tx,
								{ tenantId, actorId: userId, action: 'media.offer.versioned', target: input.id },
								caller(c),
							);
						return manageOffers(tx, { tenantId, scope }, services.now());
					},
				),
				200,
			);
		},
	);
	me.openapi(
		route({ method: 'put', path: path + '/pause', tags, request: { params, ...body(offerPause) }, responses }, true),
		async (c) => {
			const { scope } = c.req.valid('param'),
				input = c.req.valid('json');
			return c.json(
				await withPermission(
					services.db,
					c.var.claims,
					mediaPermission(scope, 'sell'),
					async (tx, { tenantId, userId }) => {
						await pauseOffer(tx, { tenantId, scope }, input, services.now());
						await audit(
							tx,
							{ tenantId, actorId: userId, action: 'media.offer.availability', target: input.id },
							caller(c),
						);
						return manageOffers(tx, { tenantId, scope }, services.now());
					},
				),
				200,
			);
		},
	);
	app.openapi(
		route({
			method: 'get',
			path: '/public/media/{tenantId}/{scope}/offers',
			tags,
			request: { params: params.extend({ tenantId: z.uuid() }) },
			responses: { 200: json(offerCatalog) },
		}),
		async (c) => {
			const ctx = c.req.valid('param');
			c.header('Cache-Control', 'private, no-store');
			return c.json(
				await inScope(services.db, { tenantId: ctx.tenantId, userId: null }, (tx) =>
					catalogOffers(tx, ctx, services.now(), !!services.mediaPayments),
				),
				200,
			);
		},
	);
}
