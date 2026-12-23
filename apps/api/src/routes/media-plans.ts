import { startTraining, saveTraining, programsWithProgress } from '../services/media/training.ts';
import { subscriptionPrograms } from '../services/media/subscriptions.ts';
import { getCookie } from 'hono/cookie';
import { inScope } from '@clinks/db/scope';
import { sql } from 'kysely';
import * as dto from '@clinks/contracts/media-assignments';
import { viewerContext, type ViewerContext } from '@clinks/contracts/media-viewer';
import { z } from 'zod';
import { body, empty, json, route, requireClientHeader, type RouteDeps, type Router } from './helpers.ts';
import { planAdministration } from '../services/media/plan-writes.ts';
import { readPlans } from '../services/media/plan-reads.ts';
import { missingViewer, resolveMediaViewer, viewerModes } from '../services/media/viewer-identity.ts';
import { mediaViewerCookie } from './media-viewer.ts';
export function registerMediaPlanRoutes(app: Router, me: Router, { services, caller }: RouteDeps) {
	const desk = planAdministration(services),
		tags = ['personal media assignments'];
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
	function withPlans<T>(
		ctx: ViewerContext,
		token: string | undefined,
		work: (tx: import('@clinks/db/scope').Tx, viewerId: string, plans: dto.PlanView[]) => Promise<T>,
	) {
		return inScope(services.db, { tenantId: ctx.tenantId, userId: null }, async (tx) => {
			const viewer = await resolveMediaViewer(tx, ctx, token, services.now());
			const plans =
				!(await viewerModes(tx, ctx)).personalAssignments || (ctx.scope === 'physio' && !viewer.linkedPatient)
					? []
					: await readPlans(tx, ctx, viewer.viewerId, true, services.now());
			const subscriptions = await subscriptionPrograms(tx, viewer, services.now());
			return work(tx, viewer.viewerId, [...plans, ...subscriptions]);
		});
	}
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
			return c.json(
				await withPlans(c.req.valid('param'), getCookie(c, mediaViewerCookie), async (tx, viewerId, p) =>
					programsWithProgress(tx, { ...c.req.valid('param'), viewerId }, p),
				),
				200,
			);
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
			const { resumeId, access } = c.req.valid('json');
			const result = await withPlans(ctx, getCookie(c, mediaViewerCookie), async (tx, viewerId, programs) => {
				const p = programs.find((row) => row.id === planId && (row.access ?? 'personal') === (access ?? 'personal'));
				if (!p) throw missingViewer();
				return startTraining(tx, { ...ctx, viewerId }, p, services.now(), resumeId);
			});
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
			const { planId, ...ctx } = c.req.valid('param'),
				{ index, seconds, trainingId } = c.req.valid('json');
			await withPlans(ctx, getCookie(c, mediaViewerCookie), async (tx, viewerId, plans) => {
				if (trainingId)
					return saveTraining(tx, { ...ctx, viewerId }, planId, trainingId, index, seconds, services.now());
				if (!plans.find((p) => p.id === planId)?.clips[index]) throw missingViewer();
				await sql`UPDATE auth.media_plans SET position_index=${index},position_seconds=${seconds} WHERE id=${planId} AND viewer_id=${viewerId} AND NOT revoked`.execute(
					tx,
				);
			});
			return c.body(null, 204);
		},
	);
}
