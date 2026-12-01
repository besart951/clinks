import { z } from 'zod';
import * as contracts from '@clinks/contracts/physio-contracts';
import { body, json, route, type RouteDeps, type Router } from './helpers.ts';

export function registerPhysioContractRoutes(app: Router, me: Router, { physioContracts: service, caller }: RouteDeps) {
	const params = z.object({ id: z.uuid() });
	const tags = ['physio'];
	me.openapi(
		route(
			{
				method: 'get',
				path: '/physio/contract-templates',
				tags,
				responses: { 200: json(z.array(contracts.contractTemplate)) },
			},
			true,
		),
		async (c) => c.json(await service.templates(c.var.claims), 200),
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/physio/contract-templates',
				tags,
				request: body(contracts.contractContent),
				responses: { 201: json(contracts.contractTemplate) },
			},
			true,
		),
		async (c) => c.json(await service.saveTemplate(c.var.claims, c.req.valid('json')), 201),
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/physio/contract-templates/{id}',
				tags,
				request: { params, ...body(contracts.templateUpdate) },
				responses: { 200: json(contracts.contractTemplate) },
			},
			true,
		),
		async (c) => {
			const input = c.req.valid('json');
			return c.json(
				await service.saveTemplate(c.var.claims, input, { id: c.req.valid('param').id, revision: input.revision }),
				200,
			);
		},
	);
	me.openapi(
		route(
			{
				method: 'delete',
				path: '/physio/contract-templates/{id}',
				tags,
				request: { params },
				responses: { 204: { description: 'Deleted' } },
			},
			true,
		),
		async (c) => {
			await service.deleteTemplate(c.var.claims, c.req.valid('param').id);
			return c.body(null, 204);
		},
	);
	me.openapi(
		route(
			{
				method: 'get',
				path: '/physio/patients/{id}/contracts',
				tags,
				request: { params },
				responses: { 200: json(z.array(contracts.patientContract)) },
			},
			true,
		),
		async (c) => c.json(await service.list(c.var.claims, c.req.valid('param').id), 200),
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/physio/patients/{id}/contracts',
				tags,
				request: { params, ...body(contracts.contractContent) },
				responses: { 201: json(contracts.issuedContract) },
			},
			true,
		),
		async (c) =>
			c.json(await service.issue(c.var.claims, c.req.valid('param').id, c.req.valid('json'), caller(c)), 201),
	);
	me.openapi(
		route(
			{
				method: 'delete',
				path: '/physio/contracts/{id}/signing',
				tags,
				request: { params },
				responses: { 204: { description: 'Revoked' } },
			},
			true,
		),
		async (c) => {
			await service.revoke(c.var.claims, c.req.valid('param').id, caller(c));
			return c.body(null, 204);
		},
	);
	me.openapi(
		route(
			{
				method: 'get',
				path: '/physio/contracts/{id}/pdf',
				tags,
				request: { params },
				responses: {
					200: {
						description: 'Archived signed patient contract',
						content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
					},
				},
			},
			true,
		),
		async (c) => {
			const { id } = c.req.valid('param');
			const bytes = await service.pdf(c.var.claims, id);
			return c.body(new Uint8Array(bytes), 200, {
				'Content-Type': 'application/pdf',
				'Content-Disposition': `attachment; filename="contract-${id}.pdf"`,
			});
		},
	);
	app.openapi(
		route({
			method: 'post',
			path: '/public/physio-contracts/preview',
			tags,
			request: body(contracts.tokenInput),
			responses: { 200: json(contracts.contractPreview) },
		}),
		async (c) => c.json(await service.preview(c.req.valid('json').token, caller(c)), 200),
	);
	app.openapi(
		route({
			method: 'post',
			path: '/public/physio-contracts/sign',
			tags,
			request: body(contracts.signatureInput),
			responses: { 200: json(contracts.signatureReceipt) },
		}),
		async (c) => c.json(await service.sign(c.req.valid('json'), caller(c)), 200),
	);
}
