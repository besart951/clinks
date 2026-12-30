import type { RouteDeps } from '../../composition/index.ts';
import * as mail from '@clinks/contracts/mail';
import { done, idParams as params, body, json, route, type Router } from '../helpers.ts';

export function registerMailSettingRoutes(me: Router, { mailSettings, caller }: RouteDeps<'mailSettings' | 'caller'>) {
	me.openapi(
		route(
			{ method: 'get', path: '/mail/settings', tags: ['mail'], responses: { 200: json(mail.mailSettingsDto) } },
			true,
		),
		async (c) => c.json(await mailSettings.settings(c.var.claims), 200),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/mail/domains',
				tags: ['mail'],
				request: body(mail.mailDomainInput),
				responses: { 201: json(mail.mailDomainDto) },
			},
			true,
		),
		async (c) => c.json(await mailSettings.addDomain(c.var.claims, c.req.valid('json'), caller(c)), 201),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/mail/domains/{id}/check',
				tags: ['mail'],
				request: { params },
				responses: { 200: json(mail.mailDomainDto) },
			},
			true,
		),
		async (c) => c.json(await mailSettings.checkDomain(c.var.claims, c.req.valid('param').id), 200),
	);

	me.openapi(
		route({ method: 'delete', path: '/mail/domains/{id}', tags: ['mail'], request: { params }, responses: done }, true),
		async (c) => {
			await mailSettings.removeDomain(c.var.claims, c.req.valid('param').id, caller(c));
			return c.body(null, 204);
		},
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/mail/filing-address',
				tags: ['mail'],
				responses: { 200: json(mail.mailSettingsDto) },
			},
			true,
		),
		async (c) => c.json(await mailSettings.rotateFilingAddress(c.var.claims, caller(c)), 200),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/mail/senders',
				tags: ['mail'],
				request: body(mail.mailSenderInput),
				responses: { 201: json(mail.mailSenderDto) },
			},
			true,
		),
		async (c) => c.json(await mailSettings.saveSender(c.var.claims, null, c.req.valid('json'), caller(c)), 201),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/mail/senders/{id}',
				tags: ['mail'],
				request: { params, ...body(mail.mailSenderInput) },
				responses: { 200: json(mail.mailSenderDto) },
			},
			true,
		),
		async (c) =>
			c.json(await mailSettings.saveSender(c.var.claims, c.req.valid('param').id, c.req.valid('json'), caller(c)), 200),
	);

	me.openapi(
		route({ method: 'delete', path: '/mail/senders/{id}', tags: ['mail'], request: { params }, responses: done }, true),
		async (c) => {
			await mailSettings.removeSender(c.var.claims, c.req.valid('param').id, caller(c));
			return c.body(null, 204);
		},
	);
}
