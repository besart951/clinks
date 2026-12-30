import type { RouteDeps } from '../../composition/index.ts';
import { z } from 'zod';
import { mediaScope, mediaVersionView } from '@clinks/contracts/media';
import { route, json, type Router } from '../helpers.ts';

/** Editorial preview. Playback rights are evaluated separately for guests and viewers. */
export function registerMediaRoutes(me: Router, { editorialVersion }: RouteDeps<'editorialVersion'>) {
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
			const version = await editorialVersion(c.var.claims, scope, assetId, id);
			c.header('Cache-Control', 'private, no-store');
			return c.json(version, 200);
		},
	);
}
