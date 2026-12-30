import type { RouteDeps } from '../../composition/index.ts';
import * as finance from '@clinks/contracts/finance';
import { z } from 'zod';
import { idParams as params, body, json, route, type Router } from '../helpers.ts';

export function registerBankImportRoutes(me: Router, { bankImports, caller }: RouteDeps<'bankImports' | 'caller'>) {
	me.openapi(
		route(
			{
				method: 'post',
				path: '/finance/bank-imports',
				tags: ['finance'],
				request: { ...body(finance.bankImportInput) },
				responses: { 201: json(finance.bankImportDto) },
			},
			true,
		),
		async (c) => c.json(await bankImports.import(c.var.claims, c.req.valid('json'), caller(c)), 201),
	);

	me.openapi(
		route(
			{
				method: 'get',
				path: '/finance/bank-imports',
				tags: ['finance'],
				responses: { 200: json(z.array(finance.bankImportDto)) },
			},
			true,
		),
		async (c) => c.json(await bankImports.imports(c.var.claims), 200),
	);

	me.openapi(
		route(
			{
				method: 'get',
				path: '/finance/export',
				tags: ['finance'],
				responses: {
					200: json(
						z.object({
							invoiceSends: z.array(z.record(z.string(), z.unknown())),
							bankImports: z.array(z.record(z.string(), z.unknown())),
							bankEntries: z.array(z.record(z.string(), z.unknown())),
						}),
					),
				},
			},
			true,
		),
		async (c) => {
			c.header('Cache-Control', 'no-store');
			return c.json(await bankImports.exportAll(c.var.claims), 200);
		},
	);

	me.openapi(
		route(
			{
				method: 'get',
				path: '/finance/bank-entries',
				tags: ['finance'],
				responses: { 200: json(z.array(finance.bankEntryDto)) },
			},
			true,
		),
		async (c) => c.json(await bankImports.openEntries(c.var.claims), 200),
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/finance/bank-entries/{id}/assign',
				tags: ['finance'],
				request: { params, ...body(finance.bankEntryAssign) },
				responses: { 204: { description: 'Booked' } },
			},
			true,
		),
		async (c) => {
			await bankImports.assign(c.var.claims, c.req.valid('param').id, c.req.valid('json').invoiceId, caller(c));
			return c.body(null, 204);
		},
	);

	me.openapi(
		route(
			{
				method: 'post',
				path: '/finance/bank-entries/{id}/ignore',
				tags: ['finance'],
				request: { params },
				responses: { 204: { description: 'Ignored' } },
			},
			true,
		),
		async (c) => {
			await bankImports.ignore(c.var.claims, c.req.valid('param').id, caller(c));
			return c.body(null, 204);
		},
	);
}
