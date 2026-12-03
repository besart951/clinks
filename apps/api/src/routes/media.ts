import { z } from 'zod';
import { mediaScope, mediaVersionView } from '@clinks/contracts/media';
import { route, json, type RouteDeps, type Router } from './helpers.ts';
import { editorialVersion } from '../services/media/core.ts';

/** Editorial preview. Playback rights are evaluated separately for guests and viewers. */
export function registerMediaRoutes(me: Router, { services }: RouteDeps) {
	me.openapi(
		route(
			{
				method: 'get',
				path: '/media/{scope}/assets/{assetId}/versions/{id}',
				tags: ['media'],
				request: { params: z.object({ scope: mediaScope, assetId: z.uuid(), id: z.uuid() }) },
				responses: { 200: json(mediaVersionView) },
			},
			true,
		),
		async (c) => {
			const { scope, assetId, id } = c.req.valid('param');
			const version = await editorialVersion(services.db, c.var.claims, scope, assetId, id);
			c.header('Cache-Control', 'private, no-store');
			return c.json(version, 200);
		},
	);
}
