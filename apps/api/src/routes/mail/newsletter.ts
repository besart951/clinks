import type { RouteDeps } from '../../composition/index.ts';
import * as newsletter from '@clinks/contracts/newsletter';
import { z } from 'zod';
import { done, idParams as params, body, json, route, type Router } from '../helpers.ts';

export function registerNewsletterRoutes(
	me: Router,
	{ newsletterForms, newsletterConsents, caller }: RouteDeps<'newsletterForms' | 'newsletterConsents' | 'caller'>,
) {
	me.openapi(
		route(
			{
				method: 'get',
				path: '/mail/newsletter-forms',
				tags: ['newsletter'],
				responses: { 200: json(z.array(newsletter.newsletterFormDto)) },
			},
			true,
		),
		async (c) => c.json(await newsletterForms.list(c.var.claims), 200),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/mail/newsletter-forms',
				tags: ['newsletter'],
				request: body(newsletter.newsletterFormInput),
				responses: { 201: json(newsletter.newsletterFormDto) },
			},
			true,
		),
		async (c) => c.json(await newsletterForms.save(c.var.claims, null, c.req.valid('json'), caller(c)), 201),
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/mail/newsletter-forms/{id}',
				tags: ['newsletter'],
				request: { params, ...body(newsletter.newsletterFormInput) },
				responses: { 200: json(newsletter.newsletterFormDto) },
			},
			true,
		),
		async (c) =>
			c.json(await newsletterForms.save(c.var.claims, c.req.valid('param').id, c.req.valid('json'), caller(c)), 200),
	);
	me.openapi(
		route(
			{
				method: 'delete',
				path: '/mail/newsletter-forms/{id}',
				tags: ['newsletter'],
				request: { params },
				responses: done,
			},
			true,
		),
		async (c) => {
			await newsletterForms.remove(c.var.claims, c.req.valid('param').id, caller(c));
			return c.body(null, 204);
		},
	);

	me.openapi(
		route(
			{
				method: 'get',
				path: '/parties/{id}/newsletter',
				tags: ['newsletter'],
				request: { params },
				responses: { 200: json(z.array(newsletter.consentDto)) },
			},
			true,
		),
		async (c) => c.json(await newsletterConsents.history(c.var.claims, c.req.valid('param').id), 200),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/parties/{id}/newsletter',
				tags: ['newsletter'],
				request: { params, ...body(newsletter.consentInput) },
				responses: done,
			},
			true,
		),
		async (c) => {
			await newsletterConsents.record(c.var.claims, c.req.valid('param').id, c.req.valid('json'));
			return c.body(null, 204);
		},
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/mail/newsletter-consents/import',
				tags: ['newsletter'],
				request: body(newsletter.consentImportInput),
				responses: { 200: json(newsletter.consentImportResult) },
			},
			true,
		),
		async (c) => c.json(await newsletterConsents.import(c.var.claims, c.req.valid('json')), 200),
	);
}
