import { librarySettings, mediaScopeParam } from '@clinks/contracts/media-settings';
import { route, body, json, type RouteDeps, type Router } from './helpers.ts';
import { manageLibrarySettings } from '../services/media-settings.ts';

export function registerMediaSettingsRoutes(me: Router, { services, caller }: RouteDeps) {
	const path = '/media/{scope}/settings';
	const tags = ['media'];
	const responses = { 200: json(librarySettings) };
	me.openapi(route({ method: 'get', path, tags, request: { params: mediaScopeParam }, responses }, true), async (c) =>
		c.json(await manageLibrarySettings(services, c.var.claims, c.req.valid('param').scope, caller(c)), 200),
	);
	me.openapi(
		route(
			{ method: 'put', path, tags, request: { params: mediaScopeParam, ...body(librarySettings) }, responses },
			true,
		),
		async (c) =>
			c.json(
				await manageLibrarySettings(services, c.var.claims, c.req.valid('param').scope, caller(c), c.req.valid('json')),
				200,
			),
	);
}
