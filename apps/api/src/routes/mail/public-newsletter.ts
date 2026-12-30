import type { RouteDeps } from '../../composition/index.ts';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import * as newsletter from '@clinks/contracts/newsletter';
import { z } from 'zod';
import { done, body, json, route, type Router } from '../helpers.ts';

export function registerPublicNewsletterRoutes(
	app: Router,
	{
		newsletterSignUp,
		unsubscribe,
		webOrigin,
		caller,
	}: RouteDeps<'newsletterSignUp' | 'unsubscribe' | 'webOrigin' | 'caller'>,
) {
	const unsubscribeParams = z.object({ token: z.string().min(10).max(1024) });
	const tokenParams = z.object({ token: z.string().min(10).max(200) });
	// Public: the sign-up form, its confirmation link and the unsubscribe link. No account; the tokens are the key.
	app.openapi(
		route({
			method: 'get',
			path: '/newsletter/forms/{token}',
			tags: ['newsletter'],
			request: { params: tokenParams },
			responses: { 200: json(newsletter.publicFormDto) },
		}),
		async (c) => c.json(await newsletterSignUp.form(c.req.valid('param').token, caller(c)), 200),
	);

	app.openapi(
		route({
			method: 'post',
			path: '/newsletter/forms/{token}',
			tags: ['newsletter'],
			request: { params: tokenParams, ...body(newsletter.signUpInput) },
			responses: { 202: { description: 'Confirmation mail queued (or quietly dropped)' } },
		}),
		async (c) => {
			await newsletterSignUp.signUp(c.req.valid('param').token, c.req.valid('json'), caller(c));
			return c.body(null, 202);
		},
	);

	app.openapi(
		route({
			method: 'post',
			path: '/newsletter/confirm/{token}',
			tags: ['newsletter'],
			request: { params: tokenParams },
			responses: { 200: json(newsletter.confirmedDto) },
		}),
		async (c) => {
			c.header('Cache-Control', 'no-store');
			return c.json(await newsletterSignUp.confirm(c.req.valid('param').token, caller(c)), 200);
		},
	);

	app.openapi(
		route({
			method: 'get',
			path: '/newsletter/unsubscribe/{token}',
			tags: ['newsletter'],
			request: { params: unsubscribeParams },
			responses: { 200: json(newsletter.unsubscribeDto) },
		}),
		async (c) => c.json(await unsubscribe.view(c.req.valid('param').token, caller(c)), 200),
	);

	app.openapi(
		route({
			method: 'post',
			path: '/newsletter/unsubscribe/{token}/reason',
			tags: ['newsletter'],
			request: { params: unsubscribeParams, ...body(newsletter.unsubscribeReason) },
			responses: done,
		}),
		async (c) => {
			await unsubscribe.reason(c.req.valid('param').token, c.req.valid('json').reason, caller(c));
			return c.body(null, 204);
		},
	);

	// The link in `List-Unsubscribe`. Mail apps POST `List-Unsubscribe=One-Click` (RFC 8058); a browser opening it
	// is sent to the page, which asks before unsubscribing (link scanners must not unsubscribe anyone).
	app.openapi(
		route({
			method: 'post',
			path: '/mail/unsubscribe/{token}',
			tags: ['newsletter'],
			request: { params: unsubscribeParams },
			responses: done,
		}),
		async (c) => {
			await unsubscribe.unsubscribe(c.req.valid('param').token, caller(c));
			return c.body(null, 204);
		},
	);

	app.openapi(
		route({
			method: 'get',
			path: '/mail/unsubscribe/{token}',
			tags: ['newsletter'],
			request: { params: unsubscribeParams },
			responses: { 302: { description: 'To the unsubscribe page' } },
		}),
		(c) => c.redirect(webLink(webOrigin(), publicRoutes.unsubscribe(c.req.valid('param').token)), 302),
	);
}
