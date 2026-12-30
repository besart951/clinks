import type { RouteDeps } from '../../composition/index.ts';
import { z } from 'zod';
import { versionUpload } from '@clinks/contracts/documents';
import { body, json, route, type Router } from '../helpers.ts';

export function registerFileRoutes(me: Router, { files, caller }: RouteDeps<'files' | 'caller'>) {
	const documentParams = z.object({ doc: z.uuid() });
	const versionParams = documentParams.extend({ id: z.uuid() });
	const versions = '/documents/{doc}/versions';
	const tags = ['files'];
	const restored = json(z.object({ id: z.uuid() }));
	me.openapi(
		route(
			{
				method: 'get',
				path: '/documents/usage',
				tags,
				responses: { 200: json(z.object({ used: z.number(), limit: z.number() })) },
			},
			true,
		),
		async (c) => c.json(await files.usage(c.var.claims), 200),
	);
	me.openapi(
		route(
			{
				method: 'get',
				path: '/documents/trash',
				tags,
				responses: { 200: json(z.array(z.object({ id: z.uuid(), name: z.string() }))) },
			},
			true,
		),
		async (c) => c.json(await files.trash(c.var.claims), 200),
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/documents/trash/{doc}/restore',
				tags,
				request: { params: documentParams },
				responses: { 200: restored },
			},
			true,
		),
		async (c) => c.json(await files.restore(c.var.claims, c.req.valid('param').doc, caller(c)), 200),
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/documents/{doc}/upload',
				tags,
				request: {
					params: documentParams,
					...body(versionUpload.extend({ tenantId: z.uuid(), name: z.string().min(1) })),
				},
				responses: { 200: json(z.object({ url: z.url().nullable() })) },
			},
			true,
		),
		async (c) => {
			c.header('Cache-Control', 'no-store');
			return c.json(await files.prepare(c.var.claims, c.req.valid('param').doc, c.req.valid('json')), 200);
		},
	);
	const bytes = { 'application/octet-stream': { schema: { type: 'string' as const, format: 'binary' } } };
	me.openapi(
		route(
			{
				method: 'get',
				path: versions + '/{id}/content',
				tags,
				request: { params: versionParams },
				responses: { 200: { description: 'Document bytes', content: bytes } },
			},
			true,
		),
		async (c) => {
			const { doc, id } = c.req.valid('param');
			return new Response(new Uint8Array(await files.read(c.var.claims, doc, id)), {
				headers: {
					'content-type': 'application/octet-stream',
					'content-disposition': 'attachment',
					'cache-control': 'private, no-store',
				},
			});
		},
	);
	me.openapi(
		route(
			{
				method: 'put',
				path: versions + '/{id}/content',
				tags,
				request: {
					params: versionParams,
					query: z.object({ mime: z.string().max(128) }),
					body: { required: true, content: bytes },
				},
				responses: { 200: restored },
			},
			true,
		),
		async (c) => {
			const { doc, id } = c.req.valid('param');
			return c.json(
				await files.commit(
					c.var.claims,
					doc,
					id,
					{ kind: 'content', mimeType: c.req.valid('query').mime, bytes: Buffer.from(await c.req.arrayBuffer()) },
					caller(c),
				),
				200,
			);
		},
	);

	me.openapi(
		route(
			{
				method: 'get',
				path: versions,
				tags: ['files'],
				request: { params: documentParams },
				responses: {
					200: json(
						z.array(z.object({ id: z.uuid(), size: z.int(), mimeType: z.string(), createdAt: z.iso.datetime() })),
					),
				},
			},
			true,
		),
		async (c) =>
			c.json(
				(await files.list(c.var.claims, c.req.valid('param').doc)).map((row) => ({
					...row,
					createdAt: row.createdAt.toISOString(),
				})),
				200,
			),
	);

	me.openapi(
		route(
			{
				method: 'get',
				path: versions + '/{id}/download',
				tags: ['files'],
				request: { params: versionParams },
				responses: { 200: json(z.object({ url: z.url() })) },
			},
			true,
		),
		async (c) => {
			const { doc, id } = c.req.valid('param');
			c.header('Cache-Control', 'no-store');
			return c.json(await files.download(c.var.claims, doc, id), 200);
		},
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: versions + '/upload',
				tags: ['files'],
				request: { params: documentParams, ...body(versionUpload) },
				responses: { 200: json(z.object({ id: z.uuid(), url: z.url() })) },
			},
			true,
		),
		async (c) => c.json(await files.upload(c.var.claims, c.req.valid('param').doc, c.req.valid('json')), 200),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: versions + '/{id}/commit',
				tags: ['files'],
				request: { params: versionParams, ...body(z.object({ restoreFrom: z.uuid().optional() })) },
				responses: { 200: json(z.object({ id: z.uuid() })) },
			},
			true,
		),
		async (c) => {
			const { doc, id } = c.req.valid('param');
			const { restoreFrom } = c.req.valid('json');
			return c.json(
				await files.commit(
					c.var.claims,
					doc,
					id,
					restoreFrom ? { kind: 'restore', from: restoreFrom } : { kind: 'direct' },
					caller(c),
				),
				200,
			);
		},
	);
}
