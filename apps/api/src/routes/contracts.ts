import { z } from 'zod';
import type { Context } from 'hono';

import { importDocxToTiptap } from '@clinks/contract-pdf';
import { contractStatuses, contractTemplateKinds } from '@clinks/domain/contracts';
import * as dto from '@clinks/contracts/contracts';
import { ApiError } from '../errors.ts';
import { body, json, route, type RouteDeps, type Router } from './helpers.ts';
import { workspace, readContract, requireWrite, invalid } from '../services/contracts/common.ts';
import * as templates from '../services/contracts/templates.ts';
import * as management from '../services/contracts/management.ts';
import { issueContractFromTemplate } from '../services/contracts/issue.ts';
import { practiceSign } from '../services/contracts/workflow.ts';
import { PublicContracts } from '../services/contracts/public.ts';

const id = z.object({ id: z.uuid() });
const token = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/u) });
const none = { description: 'Done' };
const pdf = {
	description: 'Contract PDF',
	content: { 'application/pdf': { schema: { type: 'string' as const, format: 'binary' } } },
};
const file = z.file().openapi({ type: 'string', format: 'binary' });
const pdfResponse = (bytes: Uint8Array) =>
	new Response(new Uint8Array(bytes), {
		headers: {
			'Content-Type': 'application/pdf',
			'Content-Disposition': 'inline',
			'Cache-Control': 'private, no-store',
		},
	});
const templateQuery = z.object({
	scope: dto.contractScope.optional(),
	kind: z.enum(contractTemplateKinds).optional(),
	archived: z.stringbool().optional(),
});
const contractQuery = z.object({
	mine: z.stringbool().optional(),
	scope: dto.contractScope.optional(),
	status: z.enum(contractStatuses).optional(),
	partyId: z.uuid().optional(),
	q: z.string().max(160).optional(),
});
const metadata = z.string().max(1000000);
const multipartVersion = z.object({ metadata, file });
// Hono validates every media type for a required multi-content body.
// Select the validator by Content-Type and enforce presence in the handler.
const versionBody = {
	body: {
		required: false,
		content: { 'application/json': { schema: dto.versionInput }, 'multipart/form-data': { schema: multipartVersion } },
	},
};
const docxBody = {
	body: {
		required: false,
		content: {
			'application/vnd.openxmlformats-officedocument.wordprocessingml.document': {
				schema: z.string().openapi({ format: 'binary' }),
			},
			'multipart/form-data': { schema: z.object({ file }) },
		},
	},
};
export function registerContractRoutes(app: Router, me: Router, { services, caller }: RouteDeps) {
	const pub = new PublicContracts(services);
	const guest = (c: Context) => {
		const header = c.req.header('Authorization');
		return {
			...caller(c),
			proof: header?.startsWith('ContractOTP ') ? header.slice('ContractOTP '.length) : undefined,
		};
	};
	const tags = ['contracts'];
	me.openapi(
		route(
			{
				method: 'get',
				path: '/contracts/templates',
				tags,
				request: { query: templateQuery },
				responses: { 200: json(z.array(dto.templateDto)) },
			},
			true,
		),
		async (c) => {
			return c.json(
				await workspace(services, c.var.claims, (tx) => templates.listTemplates(tx, c.req.valid('query'))),
				200,
			);
		},
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/contracts/templates',
				tags,
				request: body(dto.templateInput),
				responses: { 201: json(dto.templateDto) },
			},
			true,
		),
		async (c) => {
			return c.json(
				await workspace(services, c.var.claims, (tx, scope) =>
					templates.createTemplate(tx, scope, c.req.valid('json')),
				),
				201,
			);
		},
	);
	me.openapi(
		route(
			{
				method: 'get',
				path: '/contracts/templates/{id}',
				tags,
				request: { params: id },
				responses: { 200: json(dto.templateDetail) },
			},
			true,
		),
		async (c) => {
			return c.json(
				await workspace(services, c.var.claims, (tx) => templates.templateDetail(tx, c.req.valid('param').id)),
				200,
			);
		},
	);
	me.openapi(
		route(
			{
				method: 'patch',
				path: '/contracts/templates/{id}',
				tags,
				request: { params: id, ...body(dto.templatePatch) },
				responses: { 200: json(dto.templateDto) },
			},
			true,
		),
		async (c) => {
			return c.json(
				await workspace(services, c.var.claims, (tx, scope) =>
					templates.updateTemplate(tx, scope, c.req.valid('param').id, c.req.valid('json')),
				),
				200,
			);
		},
	);
	me.openapi(
		route(
			{ method: 'delete', path: '/contracts/templates/{id}', tags, request: { params: id }, responses: { 204: none } },
			true,
		),
		async (c) => {
			await workspace(services, c.var.claims, (tx, scope) =>
				templates.archiveTemplate(tx, scope, c.req.valid('param').id),
			);
			return c.body(null, 204);
		},
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/contracts/templates/{id}/versions',
				tags,
				request: { params: id, ...versionBody },
				responses: { 201: json(dto.versionDto) },
			},
			true,
		),
		async (c) => {
			const ident = c.req.valid('param').id;
			let input, bytes: Uint8Array | undefined;
			if (c.req.header('content-type')?.startsWith('multipart/form-data')) {
				const form = c.req.valid('form');
				if (!('file' in form)) throw invalid();
				let value: unknown;
				try {
					value = JSON.parse(form.metadata);
				} catch {
					throw invalid();
				}
				const meta = dto.versionInput.safeParse(value);
				if (!meta.success || form.file.size > 15 * 1024 * 1024) throw invalid();
				input = meta.data;
				bytes = new Uint8Array(await form.file.arrayBuffer());
			} else {
				const json = c.req.valid('json');
				if (!json || !('signerRoles' in json)) throw invalid();
				input = json;
			}
			return c.json(
				await workspace(services, c.var.claims, (tx, scope) =>
					templates.addVersion(tx, services, scope, ident, input, bytes),
				),
				201,
			);
		},
	);
	me.openapi(
		route(
			{
				method: 'get',
				path: '/contracts/templates/{id}/versions/{versionId}/base-pdf',
				tags,
				request: { params: id.extend({ versionId: z.uuid() }) },
				responses: { 200: pdf },
			},
			true,
		),
		async (c) => {
			const params = c.req.valid('param');
			return pdfResponse(
				await workspace(services, c.var.claims, (tx) =>
					templates.getBasePdf(tx, services, params.id, params.versionId),
				),
			);
		},
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/contracts/templates/import-docx',
				tags,
				request: docxBody,
				responses: { 200: json(dto.docxResult) },
			},
			true,
		),
		async (c) => {
			await workspace(services, c.var.claims, templates.requireTemplateEditor);
			let bytes: ArrayBuffer;
			if (c.req.header('content-type')?.startsWith('multipart/form-data')) {
				const form = c.req.valid('form');
				if (typeof form === 'string') throw invalid();
				bytes = await form.file.arrayBuffer();
			} else {
				if (
					c.req.header('content-type')?.split(';')[0] !==
					'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
				)
					throw invalid();
				bytes = await c.req.arrayBuffer();
			}
			if (bytes.byteLength > 10 * 1024 * 1024) throw invalid();
			try {
				return c.json(await importDocxToTiptap(new Uint8Array(bytes)), 200);
			} catch {
				throw new ApiError(422, 'error.ws.contract_docx_invalid');
			}
		},
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/contracts/templates/seed-starter',
				request: {
					query: z.object({
						locale: dto.starterSelection.shape.locale.optional(),
						keys: z.string().max(4096).optional(),
					}),
				},
				tags,
				responses: { 200: json(z.object({ created: z.int() })) },
			},
			true,
		),
		async (c) => {
			const { locale, keys } = c.req.valid('query');
			const selection =
				keys === undefined && locale === undefined
					? undefined
					: dto.starterSelection.safeParse({ locale, keys: keys?.split(',') });
			if (selection && !selection.success) throw invalid();
			return c.json(
				await workspace(services, c.var.claims, (tx, scope) => templates.seedTemplates(tx, scope, selection?.data)),
				200,
			);
		},
	);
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
			return c.json(
				await workspace(services, c.var.claims, (tx, member) =>
					management.listContracts(tx, services.now(), member, c.req.valid('query')),
				),
				200,
			);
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
			return c.json(
				await workspace(services, c.var.claims, (tx, scope) =>
					issueContractFromTemplate(tx, services, scope, c.req.valid('json'), caller(c)),
				),
				201,
			);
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
			return c.json(
				await workspace(services, c.var.claims, (tx, scope) =>
					management.contractDetail(tx, services, c.req.valid('param').id, scope),
				),
				200,
			);
		},
	);
	me.openapi(
		route({ method: 'get', path: '/contracts/{id}/pdf', tags, request: { params: id }, responses: { 200: pdf } }, true),
		async (c) => {
			return pdfResponse(
				await workspace(services, c.var.claims, (tx, scope) =>
					management.downloadPdf(tx, scope, services, c.req.valid('param').id),
				),
			);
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
			return c.json(
				await workspace(services, c.var.claims, async (tx, scope) => {
					const row = await readContract(tx, c.req.valid('param').id, true);
					await requireWrite(tx, scope, row.scope);
					return practiceSign(tx, services, row, scope, c.req.valid('json'), caller(c));
				}),
				200,
			);
		},
	);
	me.openapi(
		route(
			{ method: 'post', path: '/contracts/{id}/remind', tags, request: { params: id }, responses: { 204: none } },
			true,
		),
		async (c) => {
			await workspace(services, c.var.claims, (tx, scope) =>
				management.remind(tx, scope, services, c.req.valid('param').id),
			);
			return c.body(null, 204);
		},
	);
	me.openapi(
		route(
			{ method: 'post', path: '/contracts/{id}/revoke', tags, request: { params: id }, responses: { 204: none } },
			true,
		),
		async (c) => {
			await workspace(services, c.var.claims, (tx, scope) =>
				management.revoke(tx, scope, services, c.req.valid('param').id),
			);
			return c.body(null, 204);
		},
	);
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
			return c.json(
				await workspace(services, c.var.claims, (tx, scope) => management.getSavedSignature(tx, scope)),
				200,
			);
		},
	);
	me.openapi(
		route(
			{ method: 'put', path: '/account/signature', tags, request: body(dto.savedSignature), responses: { 204: none } },
			true,
		),
		async (c) => {
			await workspace(services, c.var.claims, (tx, scope) =>
				management.saveSignature(tx, scope, c.req.valid('json').signature),
			);
			return c.body(null, 204);
		},
	);
	me.openapi(
		route({ method: 'delete', path: '/account/signature', tags, responses: { 204: none } }, true),
		async (c) => {
			await workspace(services, c.var.claims, (tx, scope) =>
				tx
					.deleteFrom('auth.userSavedSignatures')
					.where('userId', '=', scope.userId)
					.where('tenantId', '=', scope.tenantId)
					.execute(),
			);
			return c.body(null, 204);
		},
	);
	app.openapi(
		route({
			method: 'get',
			path: '/public/contracts/sign/{token}',
			tags,
			request: { params: token },
			responses: { 200: json(dto.publicContract) },
		}),
		async (c) => {
			return c.json(await pub.view(c.req.valid('param').token, guest(c)), 200);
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
			await pub.requestOtp(c.req.valid('param').token, guest(c));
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
			return c.json(await pub.verifyOtp(c.req.valid('param').token, code, sessionId, guest(c)), 200);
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
			await pub.decline(c.req.valid('param').token, c.req.valid('json').reason, guest(c));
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
			return c.json(await pub.submit(c.req.valid('param').token, c.req.valid('json'), guest(c)), 200);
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
			return pdfResponse(await pub.pdf(c.req.valid('param').token, guest(c), false));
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
			return pdfResponse(await pub.pdf(c.req.valid('param').token, guest(c), true));
		},
	);
}
