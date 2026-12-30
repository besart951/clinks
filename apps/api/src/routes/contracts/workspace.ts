import type { RouteDeps } from '../../composition/index.ts';
import { z } from 'zod';
import { contractStatuses } from '@clinks/domain/contracts';
import * as dto from '@clinks/contracts/contracts';
import { body, json, route, type Router } from '../helpers.ts';
import { id, none, pdf, pdfResponse, tags } from './http.ts';
const contractQuery = z.object({
	mine: z.stringbool().optional(),
	scope: dto.contractScope.optional(),
	status: z.enum(contractStatuses).optional(),
	partyId: z.uuid().optional(),
	q: z.string().max(160).optional(),
});

export function registerContractRoutes(me: Router, { contracts, caller }: RouteDeps<'contracts' | 'caller'>) {
	me.openapi(
		route(
			{
				method: 'get',
				path: '/contracts',
				tags,
				request: { query: contractQuery },
				responses: { 200: json(z.array(dto.contractDto)) },
			},
			true,
		),
		async (c) => {
			return c.json(await contracts.list(c.var.claims, c.req.valid('query')), 200);
		},
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/contracts',
				tags,
				request: body(dto.issueContract),
				responses: { 201: json(dto.issued) },
			},
			true,
		),
		async (c) => {
			return c.json(await contracts.issue(c.var.claims, c.req.valid('json'), caller(c)), 201);
		},
	);
	me.openapi(
		route(
			{
				method: 'get',
				path: '/contracts/{id}',
				tags,
				request: { params: id },
				responses: { 200: json(dto.contractDetail) },
			},
			true,
		),
		async (c) => {
			return c.json(await contracts.detail(c.var.claims, c.req.valid('param').id), 200);
		},
	);
	me.openapi(
		route({ method: 'get', path: '/contracts/{id}/pdf', tags, request: { params: id }, responses: { 200: pdf } }, true),
		async (c) => {
			return pdfResponse(await contracts.pdf(c.var.claims, c.req.valid('param').id));
		},
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/contracts/{id}/practice-sign',
				tags,
				request: { params: id, ...body(dto.practiceSignature) },
				responses: { 200: json(dto.signed) },
			},
			true,
		),
		async (c) => {
			return c.json(await contracts.sign(c.var.claims, c.req.valid('param').id, c.req.valid('json'), caller(c)), 200);
		},
	);
	me.openapi(
		route(
			{ method: 'post', path: '/contracts/{id}/remind', tags, request: { params: id }, responses: { 204: none } },
			true,
		),
		async (c) => {
			await contracts.remind(c.var.claims, c.req.valid('param').id);
			return c.body(null, 204);
		},
	);
	me.openapi(
		route(
			{ method: 'post', path: '/contracts/{id}/revoke', tags, request: { params: id }, responses: { 204: none } },
			true,
		),
		async (c) => {
			await contracts.revoke(c.var.claims, c.req.valid('param').id);
			return c.body(null, 204);
		},
	);
}
