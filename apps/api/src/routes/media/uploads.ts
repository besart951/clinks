import type { RouteDeps } from '../../composition/index.ts';
import { z } from 'zod';
import { mediaScope, mediaUploadInput, mediaUploadView } from '@clinks/contracts/media-uploads';
import { route, body, json, type Router } from '../helpers.ts';

export function registerMediaUploads(
	me: Router,
	{
		putBlock,
		getUpload,
		recentUploads,
		queueUpload,
		reserveUpload,
		uploadPart,
		caller,
	}: RouteDeps<'putBlock' | 'getUpload' | 'recentUploads' | 'queueUpload' | 'reserveUpload' | 'uploadPart' | 'caller'>,
) {
	me.use('/media/:scope/uploads/*', async (c, next) => {
		c.header('Cache-Control', 'private, no-store');
		await next();
	});
	const base = '/media/{scope}/uploads' as const;
	const scope = z.object({ scope: mediaScope }),
		job = scope.extend({ id: z.uuidv7() });
	const tags = ['media'];
	const responses = { 200: json(mediaUploadView) };
	me.openapi(
		route(
			{
				method: 'get',
				path: base,
				tags,
				request: { params: scope },
				responses: {
					200: json(z.array(mediaUploadView.extend({ title: z.string(), language: z.string(), mime: z.string() }))),
				},
			},
			true,
		),
		async (c) => c.json(await recentUploads(c.var.claims, c.req.valid('param').scope), 200),
	);
	me.openapi(
		route({ method: 'post', path: base, tags, request: { params: scope, ...body(mediaUploadInput) }, responses }, true),
		async (c) =>
			c.json(await reserveUpload(c.var.claims, c.req.valid('param').scope, c.req.valid('json'), caller(c)), 200),
	);
	me.openapi(
		route({ method: 'get', path: `${base}/{id}`, tags, request: { params: job }, responses }, true),
		async (c) => {
			const p = c.req.valid('param');
			return c.json(await getUpload(c.var.claims, p.scope, p.id), 200);
		},
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: `${base}/{id}/parts/{part}`,
				tags,
				request: {
					params: job.extend({ part: z.coerce.number().int().positive() }),
					...body(z.object({ checksum: z.string().regex(/^[A-Za-z0-9+/]{43}=$/u) })),
				},
				responses: { 200: json(z.object({ url: z.url().nullable() })) },
			},
			true,
		),
		async (c) => {
			const p = c.req.valid('param');
			return c.json(await uploadPart(c.var.claims, p.scope, p.id, p.part, c.req.valid('json').checksum), 200);
		},
	);
	me.openapi(
		route(
			{
				method: 'put',
				path: `${base}/{id}/parts/{part}`,
				tags,
				request: {
					params: job.extend({ part: z.coerce.number().int().positive().max(128) }),
					body: {
						required: true,
						content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } },
					},
				},
				responses: { 204: { description: 'Verified upload part' } },
			},
			true,
		),
		async (c) => {
			const p = c.req.valid('param');
			await putBlock(c.var.claims, p.scope, p.id, p.part, new Uint8Array(await c.req.arrayBuffer()));
			return c.body(null, 204);
		},
	);
	for (const op of ['finish', 'retry'] as const) {
		me.openapi(
			route({ method: 'post', path: `${base}/{id}/${op}`, tags, request: { params: job }, responses }, true),
			async (c) => {
				const p = c.req.valid('param');
				return c.json(await queueUpload(c.var.claims, p.scope, p.id, op === 'retry', caller(c)), 200);
			},
		);
	}
}
