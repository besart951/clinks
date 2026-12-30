import type { RouteDeps } from '../../composition/index.ts';
import { z } from 'zod';
import * as dto from '@clinks/contracts/contracts';
import { body, json, route, type Router } from '../helpers.ts';
import { none, tags } from './http.ts';

export function registerSignatureRoutes(me: Router, { signatures }: RouteDeps<'signatures'>) {
	me.openapi(
		route(
			{
				method: 'get',
				path: '/account/signature',
				tags,
				responses: { 200: json(z.object({ signature: dto.savedSignature.shape.signature.nullable() })) },
			},
			true,
		),
		async (c) => {
			return c.json(await signatures.read(c.var.claims), 200);
		},
	);
	me.openapi(
		route(
			{ method: 'put', path: '/account/signature', tags, request: body(dto.savedSignature), responses: { 204: none } },
			true,
		),
		async (c) => {
			await signatures.save(c.var.claims, c.req.valid('json').signature);
			return c.body(null, 204);
		},
	);
	me.openapi(
		route({ method: 'delete', path: '/account/signature', tags, responses: { 204: none } }, true),
		async (c) => {
			await signatures.remove(c.var.claims);
			return c.body(null, 204);
		},
	);
}
