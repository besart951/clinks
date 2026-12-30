import type { RouteDeps } from '../../composition/index.ts';
import { getCookie } from 'hono/cookie';
import * as dto from '@clinks/contracts/media-assignments';
import { viewerContext } from '@clinks/contracts/media-viewer';
import { z } from 'zod';
import { body, empty, json, route, type Router } from '../helpers.ts';
import { requireClientHeader } from '../../http/session.ts';
import { mediaViewerCookie } from './viewer.ts';
export function registerMediaPlanRoutes(
	app: Router,
	me: Router,
	{ desk, programs, caller }: RouteDeps<'desk' | 'programs' | 'caller'>,
) {
	const tags = ['personal media assignments'];
	const staff = '/media/{scope}/recipients/{recipientId}/plans' as const;
	const portal = '/public/media/{tenantId}/{scope}/viewer/plans' as const;
	me.openapi(
		route(
			{
				method: 'get',
				path: '/media/physio/playlists/{playlistId}/updates',
				tags,
				request: { params: z.object({ playlistId: z.uuid() }), query: z.object({ cursor: z.uuid().optional() }) },
				responses: { 200: json(dto.playlistUpdates) },
			},
			true,
		),
		async (c) => {
			c.header('Cache-Control', 'private, no-store');
			return c.json(
				await desk.updates(c.var.claims, c.req.valid('param').playlistId, c.req.valid('query').cursor),
				200,
			);
		},
	);
	me.openapi(
		route(
			{ method: 'get', path: staff, tags, request: { params: dto.planOwner }, responses: { 200: json(dto.planDesk) } },
			true,
		),
		async (c) => {
			const { scope, recipientId } = c.req.valid('param');
			c.header('Cache-Control', 'private, no-store');
			return c.json(await desk.desk(c.var.claims, scope, recipientId), 200);
		},
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: staff,
				tags,
				request: { params: dto.planOwner, ...body(dto.newPlan) },
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			const { scope, recipientId } = c.req.valid('param'),
				input = c.req.valid('json');
			await desk.save(c.var.claims, scope, recipientId, input.planId, input, caller(c));
			return c.body(null, 204);
		},
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: `${staff}/{planId}`,
				tags,
				request: { params: dto.planItem, ...body(dto.changePlan) },
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			const { scope, recipientId, planId } = c.req.valid('param');
			await desk.save(c.var.claims, scope, recipientId, planId, c.req.valid('json'), caller(c));
			return c.body(null, 204);
		},
	);
	app.openapi(
		route({
			method: 'get',
			path: portal,
			tags,
			request: { params: viewerContext },
			responses: { 200: json(z.array(dto.planView)) },
		}),
		async (c) => {
			c.header('Cache-Control', 'private, no-store');
			return c.json(await programs.list(c.req.valid('param'), getCookie(c, mediaViewerCookie)), 200);
		},
	);
	app.openapi(
		route({
			method: 'post',
			path: `${portal}/{planId}/training`,
			tags,
			request: { params: dto.portalPlan, ...body(dto.openTraining) },
			responses: { 200: json(dto.planView) },
		}),
		async (c) => {
			requireClientHeader(c);
			c.header('Cache-Control', 'private, no-store');
			const { planId, ...ctx } = c.req.valid('param');

			const result = await programs.start(ctx, getCookie(c, mediaViewerCookie), planId, c.req.valid('json'));
			return c.json(result, 200);
		},
	);
	app.openapi(
		route({
			method: 'put',
			path: `${portal}/{planId}/position`,
			tags,
			request: { params: dto.portalPlan, ...body(dto.planPosition) },
			responses: { 204: empty() },
		}),
		async (c) => {
			requireClientHeader(c);
			c.header('Cache-Control', 'private, no-store');
			const { planId, ...ctx } = c.req.valid('param');
			await programs.save(ctx, getCookie(c, mediaViewerCookie), planId, c.req.valid('json'));
			return c.body(null, 204);
		},
	);
}
