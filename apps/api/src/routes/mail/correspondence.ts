import type { RouteDeps } from '../../composition/index.ts';
import * as mail from '@clinks/contracts/mail';
import { z } from 'zod';
import { done, body, json, route, type Router } from '../helpers.ts';

export function registerMailRoutes(
	me: Router,
	{
		mailCompose,
		appointmentMail,
		mailExport,
		caller,
	}: RouteDeps<'mailCompose' | 'appointmentMail' | 'mailExport' | 'caller'>,
) {
	me.openapi(
		route(
			{ method: 'get', path: '/mail/my-senders', tags: ['mail'], responses: { 200: json(z.array(mail.ownSenderDto)) } },
			true,
		),
		async (c) => c.json(await mailCompose.senders(c.var.claims), 200),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/mail/send',
				tags: ['mail'],
				request: body(mail.mailSendInput),
				responses: { 201: json(mail.mailSendResult) },
			},
			true,
		),
		async (c) => c.json(await mailCompose.send(c.var.claims, c.req.valid('json'), caller(c)), 201),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/mail/send/cancel',
				tags: ['mail'],
				request: body(mail.mailSendCancelInput),
				responses: { 200: json(z.object({ cancelled: z.number().int() })) },
			},
			true,
		),
		async (c) => c.json(await mailCompose.cancel(c.var.claims, c.req.valid('json'), caller(c)), 200),
	);

	me.openapi(
		route(
			{
				method: 'get',
				path: '/mail/appointment-settings',
				tags: ['mail'],
				responses: { 200: json(mail.appointmentMailSettings) },
			},
			true,
		),
		async (c) => c.json(await appointmentMail.get(c.var.claims), 200),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/mail/appointment-settings',
				tags: ['mail'],
				request: body(mail.appointmentMailSettings),
				responses: done,
			},
			true,
		),
		async (c) => {
			await appointmentMail.save(c.var.claims, c.req.valid('json'), caller(c));
			return c.body(null, 204);
		},
	);

	me.openapi(
		route(
			{
				method: 'get',
				path: '/mail/export',
				tags: ['mail'],
				responses: { 200: json(z.record(z.string(), z.array(z.unknown()))) },
			},
			true,
		),
		async (c) => c.json(await mailExport.export(c.var.claims), 200),
	);
}
