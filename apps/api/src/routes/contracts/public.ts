import type { RouteDeps } from '../../composition/index.ts';
import type { Context } from 'hono';
import * as dto from '@clinks/contracts/contracts';
import { body, json, route, type Router } from '../helpers.ts';
import { token, none, pdf, pdfResponse, tags } from './http.ts';

export function registerPublicContractRoutes(
	app: Router,
	{ publicContracts, caller }: RouteDeps<'publicContracts' | 'caller'>,
) {
	const guest = (c: Context) => {
		const header = c.req.header('Authorization');
		return {
			...caller(c),
			proof: header?.startsWith('ContractOTP ') ? header.slice('ContractOTP '.length) : undefined,
		};
	};
	app.openapi(
		route({
			method: 'get',
			path: '/public/contracts/sign/{token}',
			tags,
			request: { params: token },
			responses: { 200: json(dto.publicContract) },
		}),
		async (c) => {
			return c.json(await publicContracts.view(c.req.valid('param').token, guest(c)), 200);
		},
	);
	app.openapi(
		route({
			method: 'post',
			path: '/public/contracts/sign/{token}/otp/request',
			tags,
			request: { params: token },
			responses: { 204: none },
		}),
		async (c) => {
			await publicContracts.requestOtp(c.req.valid('param').token, guest(c));
			return c.body(null, 204);
		},
	);
	app.openapi(
		route({
			method: 'post',
			path: '/public/contracts/sign/{token}/otp/verify',
			tags,
			request: { params: token, ...body(dto.otp) },
			responses: { 200: json(dto.otpSession) },
		}),
		async (c) => {
			const { code, sessionId } = c.req.valid('json');
			return c.json(await publicContracts.verifyOtp(c.req.valid('param').token, code, sessionId, guest(c)), 200);
		},
	);
	app.openapi(
		route({
			method: 'post',
			path: '/public/contracts/sign/{token}/decline',
			tags,
			request: { params: token, ...body(dto.decline) },
			responses: { 204: none },
		}),
		async (c) => {
			await publicContracts.decline(c.req.valid('param').token, c.req.valid('json').reason, guest(c));
			return c.body(null, 204);
		},
	);
	app.openapi(
		route({
			method: 'post',
			path: '/public/contracts/sign/{token}/submit',
			tags,
			request: { params: token, ...body(dto.submit) },
			responses: { 200: json(dto.signed) },
		}),
		async (c) => {
			return c.json(await publicContracts.submit(c.req.valid('param').token, c.req.valid('json'), guest(c)), 200);
		},
	);
	app.openapi(
		route({
			method: 'get',
			path: '/public/contracts/sign/{token}/base-pdf',
			tags,
			request: { params: token },
			responses: { 200: pdf },
		}),
		async (c) => {
			return pdfResponse(await publicContracts.pdf(c.req.valid('param').token, guest(c), false));
		},
	);
	app.openapi(
		route({
			method: 'get',
			path: '/public/contracts/sign/{token}/sealed-pdf',
			tags,
			request: { params: token },
			responses: { 200: pdf },
		}),
		async (c) => {
			return pdfResponse(await publicContracts.pdf(c.req.valid('param').token, guest(c), true));
		},
	);
}
