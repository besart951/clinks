import type { RouteDeps } from '../../composition/index.ts';
import { playbackFile } from '@clinks/contracts/media-playback';
import { z } from 'zod';
import {
	editorialIndex,
	editorialRecord,
	editorialChange,
	editorialBlock,
	editorialKind,
	writeEditorial,
} from '@clinks/contracts/media-editorial';
import { mediaScopeParam } from '@clinks/contracts/media-settings';
import { route, body, json, type Router } from '../helpers.ts';
export function registerMediaEditorial(me: Router, { editorial, caller }: RouteDeps<'editorial' | 'caller'>) {
	const root = '/media/{scope}/editorial';
	const item = root + '/{kind}/{id}';
	const tags = ['media'];
	const params = mediaScopeParam.extend({ kind: editorialKind, id: z.uuidv7() });
	me.openapi(
		route(
			{
				method: 'get',
				path: root + '/preview/{id}/{file}',
				tags,
				request: {
					params: mediaScopeParam.extend({
						id: z.uuidv7(),
						file: playbackFile.refine((f) => f.endsWith('.ts') || f.endsWith('.m3u8')),
					}),
				},
				responses: { 200: { description: 'Editorial HLS preview' } },
			},
			true,
		),
		async (c) => {
			const { scope, id, file } = c.req.valid('param');
			const bytes = await editorial.preview(c.var.claims, scope, id, file);
			return c.body(bytes, 200, {
				'Cache-Control': 'private, no-store',
				'Content-Type': file.endsWith('.ts') ? 'video/mp2t' : 'application/vnd.apple.mpegurl',
			});
		},
	);
	const responses = { 200: json(editorialRecord) };
	me.openapi(route({ method: 'get', path: item, tags, request: { params }, responses }, true), async (c) => {
		const { scope, kind, id } = c.req.valid('param');
		return c.json(await editorial.draft(c.var.claims, scope, kind, id), 200);
	});

	me.openapi(
		route(
			{
				method: 'get',
				path: root,
				tags,
				request: { params: mediaScopeParam },
				responses: { 200: json(editorialIndex) },
			},
			true,
		),
		async (c) => {
			const { scope } = c.req.valid('param');
			return c.json(await editorial.index(c.var.claims, scope), 200);
		},
	);
	me.openapi(
		route({ method: 'put', path: item, tags, request: { params, ...body(writeEditorial) }, responses }, true),
		async (c) => {
			const { scope, kind, id } = c.req.valid('param');
			return c.json(
				await editorial.change(c.var.claims, caller(c), scope, kind, id, {
					type: 'save',
					...c.req.valid('json'),
				}),
				200,
			);
		},
	);
	me.openapi(
		route(
			{ method: 'post', path: item + '/publish', tags, request: { params, ...body(editorialChange) }, responses },
			true,
		),
		async (c) => {
			const { scope, kind, id } = c.req.valid('param');
			return c.json(
				await editorial.change(c.var.claims, caller(c), scope, kind, id, {
					type: 'publish',
					...c.req.valid('json'),
				}),
				200,
			);
		},
	);
	me.openapi(
		route(
			{ method: 'put', path: item + '/blocked', tags, request: { params, ...body(editorialBlock) }, responses },
			true,
		),
		async (c) => {
			const { scope, kind, id } = c.req.valid('param');
			return c.json(
				await editorial.change(c.var.claims, caller(c), scope, kind, id, {
					type: 'block',
					...c.req.valid('json'),
				}),
				200,
			);
		},
	);
	me.openapi(
		route(
			{
				method: 'get',
				path: item + '/affected-plans',
				tags,
				request: { params },
				responses: {
					200: json(
						z.object({
							count: z.int().nonnegative(),
							offers: z.int().nonnegative(),
							paid: z.int().nonnegative(),
							links: z.array(z.object({ planId: z.uuid(), recipientId: z.uuid(), through: z.iso.date() })),
						}),
					),
				},
			},
			true,
		),
		async (c) => {
			const { scope, kind, id } = c.req.valid('param');
			return c.json(await editorial.impact(c.var.claims, scope, kind, id), 200);
		},
	);
}
