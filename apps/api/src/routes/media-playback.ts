import { getCookie } from 'hono/cookie';
import { viewerContext } from '@clinks/contracts/media-viewer';
import { playbackClip, playbackParams, playbackSession } from '@clinks/contracts/media-playback';
import { route, body, json, requireClientHeader, type Router, type RouteDeps } from './helpers.ts';
import { mediaPlayback } from '../services/media-playback.ts';
import { mediaViewerCookie } from './media-viewer.ts';

export function registerPlayback(app: Router, { services }: RouteDeps) {
	const playback = mediaPlayback(services);
	const path = '/public/media/{tenantId}/{scope}/play' as const;
	for (const p of ['/public/media/:tenantId/:scope/play', '/public/media/:tenantId/:scope/play/*'])
		app.use(p, async (c, next) => {
			c.header('Cache-Control', 'private, no-store');
			c.header('Referrer-Policy', 'no-referrer');
			c.header('X-Content-Type-Options', 'nosniff');
			await next();
		});
	app.openapi(
		route({
			method: 'post',
			path,
			tags: ['media'],
			request: { params: viewerContext, ...body(playbackClip) },
			responses: { 200: json(playbackSession) },
		}),
		async (c) => {
			requireClientHeader(c);
			return c.json(
				await playback.issue(c.req.valid('param'), c.req.valid('json'), getCookie(c, mediaViewerCookie)),
				200,
			);
		},
	);
	app.openapi(
		route({
			method: 'get',
			path: `${path}/{ticket}/{file}`,
			tags: ['media'],
			request: { params: playbackParams },
			responses: { 200: { description: 'Authorized HLS rendition, captions or poster' } },
		}),
		async (c) => {
			const { tenantId, scope, ticket, file } = c.req.valid('param');
			const bytes = await playback.read({ tenantId, scope }, ticket, file, getCookie(c, mediaViewerCookie));
			const type = file.endsWith('.m3u8')
				? 'application/vnd.apple.mpegurl'
				: file.endsWith('.ts')
					? 'video/mp2t'
					: file.endsWith('.vtt')
						? 'text/vtt; charset=utf-8'
						: 'image/jpeg';
			return c.body(bytes, 200, { 'Content-Type': type });
		},
	);
}
