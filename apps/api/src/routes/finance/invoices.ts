import type { RouteDeps } from '../../composition/index.ts';
import * as finance from '@clinks/contracts/finance';
import { z } from 'zod';
import { idParams as params, body, json, route, type Router } from '../helpers.ts';

export function registerInvoiceRoutes(me: Router, { invoices, caller }: RouteDeps<'invoices' | 'caller'>) {
	me.openapi(
		route(
			{
				method: 'get',
				path: '/finance/invoices/{id}/pdf',
				tags: ['finance'],
				request: { params },
				responses: { 200: json(z.object({ url: z.string() })) },
			},
			true,
		),
		async (c) => {
			c.header('Cache-Control', 'no-store');
			return c.json(await invoices.pdf(c.var.claims, c.req.valid('param').id), 200);
		},
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/finance/invoices/{id}/send',
				tags: ['finance'],
				request: { params, ...body(finance.invoiceSendInput) },
				responses: { 201: json(finance.invoiceSendDto) },
			},
			true,
		),
		async (c) =>
			c.json(await invoices.send(c.var.claims, c.req.valid('param').id, c.req.valid('json'), caller(c)), 201),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/finance/invoices/{id}/remind',
				tags: ['finance'],
				request: { params, ...body(finance.invoiceSendInput) },
				responses: { 201: json(finance.invoiceSendDto) },
			},
			true,
		),
		async (c) =>
			c.json(await invoices.remind(c.var.claims, c.req.valid('param').id, c.req.valid('json'), caller(c)), 201),
	);

	me.openapi(
		route(
			{
				method: 'get',
				path: '/finance/invoices/{id}/sends',
				tags: ['finance'],
				request: { params },
				responses: { 200: json(z.array(finance.invoiceSendDto)) },
			},
			true,
		),
		async (c) => c.json(await invoices.sends(c.var.claims, c.req.valid('param').id), 200),
	);
}
