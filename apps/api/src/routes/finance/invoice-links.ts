import type { RouteDeps } from '../../composition/index.ts';
import * as finance from '@clinks/contracts/finance';
import { z } from 'zod';
import { body, json, route, type Router } from '../helpers.ts';

export function registerInvoiceLinkRoutes(app: Router, { invoiceLinks, caller }: RouteDeps<'invoiceLinks' | 'caller'>) {
	const link = z.object({ token: z.string().min(16).max(200) });
	// The recipient's side of a secure link: no account, the token and the postcode of the billing address.
	app.openapi(
		route({
			method: 'get',
			path: '/invoice-links/{token}',
			tags: ['finance'],
			request: { params: link },
			responses: { 200: json(finance.invoiceLinkDetails) },
		}),
		async (c) => {
			c.header('Cache-Control', 'no-store');
			return c.json(await invoiceLinks.details(c.req.valid('param').token, caller(c)), 200);
		},
	);

	app.openapi(
		route({
			method: 'post',
			path: '/invoice-links/{token}',
			tags: ['finance'],
			request: {
				params: link,
				...body(finance.invoiceLinkOpen),
			},
			responses: { 200: json(finance.invoiceLinkFile) },
		}),
		async (c) => {
			c.header('Cache-Control', 'no-store');
			const { token } = c.req.valid('param');
			return c.json(await invoiceLinks.open(token, c.req.valid('json').postcode, caller(c)), 200);
		},
	);
}
