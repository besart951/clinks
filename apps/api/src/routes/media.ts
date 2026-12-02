import { z } from 'zod';
import { mediaScope, mediaVersionView } from '@clinks/contracts/media';
import { mediaPermission } from '@clinks/domain/media';
import { route, json, type RouteDeps, type Router } from './helpers.ts';
import { withPermission } from '../services/permissions.ts';
import { ApiError } from '../errors.ts';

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
			const version = await withPermission(services.db, c.var.claims, mediaPermission(scope, 'edit'), (tx, actor) =>
				tx
					.selectFrom('mediaVersions')
					.select(['id', 'assetId', 'scope', 'title', 'language', 'durationSeconds'])
					.where('tenantId', '=', actor.tenantId)
					.where('scope', '=', scope)
					.where('assetId', '=', assetId)
					.where('id', '=', id)
					.executeTakeFirst(),
			);
			if (!version) throw new ApiError(404, 'error.ws.not_found');
			c.header('Cache-Control', 'private, no-store');
			return c.json(version, 200);
		},
	);
}
