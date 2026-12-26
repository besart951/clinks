import { z } from 'zod';
import { sql } from 'kysely';
import { asTenantSystem, inScope } from '@clinks/db/scope';
import { mediaScope } from '@clinks/contracts/media';
import {
	offerCatalog,
	offerManagement,
	offerSubscription,
	offerPause,
	offerWrite,
} from '@clinks/contracts/media-offers';
import { mediaPermission } from '@clinks/domain/media';
import { route, json, body, type RouteDeps, type Router } from './helpers.ts';
import { withPermission } from '../services/permissions.ts';
import { catalogOffers, manageOffers, setSubscription, pauseOffer, saveOffer } from '../services/media/offers.ts';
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
			await withPermission(services.db, c.var.claims, mediaPermission(scope, 'sell'), async (tx, actor) => {
				const { tenantId } = actor;
				const result = await manageOffers(tx, { tenantId, scope }, services.now());
				if (scope !== 'physio') return result;
				const now = services.now();
				return asTenantSystem(tx, actor, async (db) => {
					const subscriptions = await sql<{
						id: string;
						count: number;
					}>`SELECT v.offer_id as id,count(distinct o.viewer_id)::int as count FROM auth.media_orders o JOIN auth.media_settlements s ON s.order_id=o.id JOIN media_offer_versions v ON v.id=o.offer_version_id WHERE o.tenant_id=${tenantId} AND o.scope=${scope} AND NOT s.refunded AND s.starts_at<=${now} AND s.ends_at>${now} AND v.unit IN ('month','year') GROUP BY v.offer_id`.execute(
						db,
					);
					const playlists = await sql<{
						title: string;
					}>`SELECT p.details->>'title' as title FROM media_playlist_versions p JOIN media_playlists l ON l.current_version_id=p.id JOIN media_sale_targets st ON st.id=p.id AND st.kind='playlist' WHERE p.tenant_id=${tenantId} AND p.scope=${scope} AND p.details->>'inSubscription'='true'`.execute(
						db,
					);
					return { ...result, subscriptions: subscriptions.rows, playlists: playlists.rows.map((p) => p.title) };
				});
			}),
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
		route(
			{ method: 'put', path: path + '/subscription', tags, request: { params, ...body(offerSubscription) }, responses },
			true,
		),
		async (c) => {
			const { scope } = c.req.valid('param'),
				input = c.req.valid('json');
			return c.json(
				await withPermission(
					services.db,
					c.var.claims,
					mediaPermission(scope, 'sell'),
					async (tx, { tenantId, userId }) => {
						await setSubscription(tx, { tenantId, scope }, input, services.now());
						await audit(
							tx,
							{ tenantId, actorId: userId, action: 'media.offer.subscription', target: input.id },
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
