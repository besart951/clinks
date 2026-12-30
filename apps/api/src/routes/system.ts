import type { RouteDeps } from '../composition/index.ts';
import { z } from 'zod';
import { json, route, type Router } from './helpers.ts';

export function registerSystemRoutes(app: Router, { ready, publicKeys }: RouteDeps<'ready' | 'publicKeys'>) {
	app.openapi(
		route({
			method: 'get',
			path: '/health',
			tags: ['system'],
			responses: { 200: json(z.object({ status: z.literal('ok') })) },
		}),
		async (c) => {
			await ready();
			return c.json({ status: 'ok' as const }, 200);
		},
	);

	app.openapi(
		route({
			method: 'get',
			path: '/.well-known/jwks.json',
			tags: ['system'],
			responses: { 200: json(z.object({ keys: z.array(z.record(z.string(), z.unknown())) })) },
		}),
		(c) => {
			c.header('Cache-Control', 'public, max-age=300');
			return c.json(publicKeys(), 200);
		},
	);
}
