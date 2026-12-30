import type { ViewerContext, ViewerPortal } from '@clinks/contracts/media-viewer';
import * as dto from '@clinks/contracts/media-viewer';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { RouteDeps } from '../../composition/index.ts';
import { requireClientHeader } from '../../http/session.ts';
import { body, empty, json, route, type Router } from '../helpers.ts';

export const mediaViewerCookie = 'clinks_media_viewer';
const cookiePath = ({ tenantId, scope }: ViewerContext) => `/public/media/${tenantId}/${scope}/`;
export function registerMediaViewerRoutes(
	app: Router,
	me: Router,
	{ access, caller }: RouteDeps<'access' | 'caller'>,
	secure: boolean,
) {
	const tags = ['media viewers'];
	const path = '/public/media/{tenantId}/{scope}/viewer' as const;
	function deliver(c: Context, result: { token: string; summary: ViewerPortal }) {
		setCookie(c, mediaViewerCookie, result.token, {
			path: cookiePath(result.summary),
			httpOnly: true,
			secure,
			sameSite: 'Strict',
			maxAge: access.cookieSeconds,
		});
		return result.summary;
	}
	for (const scoped of ['/public/media/:tenantId/:scope/viewer', '/public/media/:tenantId/:scope/viewer/*'])
		app.use(scoped, async (c, next) => {
			c.header('Cache-Control', 'private, no-store');
			await next();
		});
	me.openapi(
		route(
			{
				method: 'post',
				path: '/media/physio/viewer-invitations',
				tags,
				request: body(dto.invitePatientViewer),
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await access.invite(c.var.claims, c.req.valid('json'), caller(c));
			return c.body(null, 204);
		},
	);
	app.openapi(
		route({
			method: 'post',
			path: `${path}/code`,
			tags,
			request: { params: dto.viewerContext, ...body(dto.viewerCodeRequest) },
			responses: { 202: json(dto.viewerChallenge) },
		}),
		async (c) => {
			requireClientHeader(c);
			const i = c.req.valid('json');
			return c.json(await access.start(c.req.valid('param'), i.email, i.invitation, caller(c)), 202);
		},
	);
	app.openapi(
		route({
			method: 'post',
			path: `${path}/confirm`,
			tags,
			request: { params: dto.viewerContext, ...body(dto.viewerConfirm) },
			responses: { 200: json(dto.viewerPortal) },
		}),
		async (c) => {
			requireClientHeader(c);
			const i = c.req.valid('json');
			return c.json(deliver(c, await access.confirm(c.req.valid('param'), i.id, i.code, caller(c))), 200);
		},
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: `${path}/account`,
				tags,
				request: { params: dto.viewerContext, ...body(dto.viewerAccount) },
				responses: { 200: json(dto.viewerPortal) },
			},
			true,
		),
		async (c) => {
			requireClientHeader(c);
			c.header('Cache-Control', 'private, no-store');
			return c.json(
				deliver(c, await access.account(c.var.claims, c.req.valid('param'), c.req.valid('json').invitation)),
				200,
			);
		},
	);
	app.openapi(
		route({
			method: 'get',
			path,
			tags,
			request: { params: dto.viewerContext },
			responses: { 200: json(dto.viewerPortal) },
		}),
		async (c) => {
			const ctx = c.req.valid('param');
			return c.json(await access.portal(ctx, getCookie(c, mediaViewerCookie)), 200);
		},
	);
	app.openapi(
		route({ method: 'delete', path, tags, request: { params: dto.viewerContext }, responses: { 204: empty() } }),
		async (c) => {
			requireClientHeader(c);
			const ctx = c.req.valid('param'),
				token = getCookie(c, mediaViewerCookie);
			if (token) await access.signOut(ctx, token);
			deleteCookie(c, mediaViewerCookie, { path: cookiePath(ctx), secure, sameSite: 'Strict' });
			return c.body(null, 204);
		},
	);
}
