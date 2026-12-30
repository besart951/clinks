import type { RouteDeps } from '../../composition/index.ts';
import { z } from 'zod';
import { contractTemplateKinds } from '@clinks/domain/contracts';
import * as dto from '@clinks/contracts/contracts';
import { ApiError } from '../../errors.ts';
import { body, json, route, type Router } from '../helpers.ts';
import { id, none, pdf, pdfResponse, tags } from './http.ts';
const file = z.file().openapi({ type: 'string', format: 'binary' });
const templateQuery = z.object({
	scope: dto.contractScope.optional(),
	kind: z.enum(contractTemplateKinds).optional(),
	archived: z.stringbool().optional(),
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
const invalid = () => new ApiError(400, 'error.validation');

export function registerContractTemplateRoutes(me: Router, { templates }: RouteDeps<'templates'>) {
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
			return c.json(await templates.list(c.var.claims, c.req.valid('query')), 200);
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
			return c.json(await templates.create(c.var.claims, c.req.valid('json')), 201);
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
			return c.json(await templates.detail(c.var.claims, c.req.valid('param').id), 200);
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
			return c.json(await templates.update(c.var.claims, c.req.valid('param').id, c.req.valid('json')), 200);
		},
	);
	me.openapi(
		route(
			{ method: 'delete', path: '/contracts/templates/{id}', tags, request: { params: id }, responses: { 204: none } },
			true,
		),
		async (c) => {
			await templates.archive(c.var.claims, c.req.valid('param').id);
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
			return c.json(await templates.addVersion(c.var.claims, ident, input, bytes), 201);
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
			return pdfResponse(await templates.basePdf(c.var.claims, params.id, params.versionId));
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
			return c.json(
				await templates.importDocx(c.var.claims, async () => {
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
					return bytes;
				}),
				200,
			);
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
			return c.json(await templates.seed(c.var.claims, selection?.data), 200);
		},
	);
}
