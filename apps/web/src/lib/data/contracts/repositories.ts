import { ApiError } from '../api-error.ts';
import type { z } from 'zod';
import type * as schema from '@clinks/contracts/contracts';
import type { ContractScope, ContractStatus, TypedSignature, VectorSignatureStrokes } from '@clinks/domain/contracts';
import type { ApiRequests, Downloads } from '../http.ts';
export type TemplateDetail = z.infer<typeof schema.templateDetail>;
export type Version = z.infer<typeof schema.versionDto>;
export type ContractDetail = z.infer<typeof schema.contractDetail>;
export type ContractFilters = {
	mine?: true;
	scope?: ContractScope;
	status?: ContractStatus;
	partyId?: string;
	q?: string;
};
export type Signature = TypedSignature | VectorSignatureStrokes;
export type IssueRequest = schema.IssueContract;
export type TemplateCreate = schema.TemplateInput & { requestId: string };
export type VersionCreate = schema.VersionInput & { requestId: string };
export type ContractRepos = ReturnType<typeof remoteContractRepos>;
function query(filters: ContractFilters) {
	const result = new URLSearchParams();
	for (const [key, v] of Object.entries(filters)) if (v) result.set(key, String(v));
	return result.size ? '?' + result : '';
}
const segment = encodeURIComponent;
export function remoteContractRepos(client: ApiRequests & Downloads) {
	const template = (id: string) => '/contracts/templates/' + segment(id);
	const record = (id: string) => '/contracts/' + segment(id);
	return {
		contractTemplatesRepo: {
			list: (scope?: ContractScope) =>
				client.request<schema.TemplateDto[]>('GET', '/contracts/templates' + query({ scope })),
			get: (id: string) => client.request<TemplateDetail>('GET', template(id)),
			create: (input: TemplateCreate) => client.request<schema.TemplateDto>('POST', '/contracts/templates', input),
			patch: (id: string, input: z.infer<typeof schema.templatePatch>) =>
				client.request<schema.TemplateDto>('PATCH', template(id), input),
			archive: (id: string) => client.request<void>('DELETE', template(id)),
			version: (id: string, input: VersionCreate, pdf?: Blob) => {
				let body: FormData | VersionCreate = input;
				if (pdf) {
					body = new FormData();
					body.set('metadata', JSON.stringify(input));
					body.set('file', pdf, 'template.pdf');
				}
				return client.request<Version>('POST', template(id) + '/versions', body);
			},
			basePdf: (id: string, v: string) => client.download(template(id) + '/versions/' + segment(v) + '/base-pdf'),
			importWord: (file: File) => {
				const data = new FormData();
				data.set('file', file);
				return client.request<z.infer<typeof schema.docxResult>>('POST', '/contracts/templates/import-docx', data);
			},
			seed: (selection?: schema.StarterSelection) =>
				client.request<{ created: number }>(
					'POST',
					'/contracts/templates/seed-starter' +
						(selection ? '?' + new URLSearchParams({ locale: selection.locale, keys: selection.keys.join(',') }) : ''),
					{},
				),
		},
		contractsRepo: {
			list: (filters: ContractFilters) => client.request<schema.ContractDto[]>('GET', '/contracts' + query(filters)),
			get: (id: string) => client.request<ContractDetail>('GET', record(id)),
			issue: (input: IssueRequest) => client.request<z.infer<typeof schema.issued>>('POST', '/contracts', input),
			practiceSign: async (id: string, input: z.infer<typeof schema.practiceSignature>) => {
				await client.request('POST', record(id) + '/practice-sign', input);
			},
			remind: async (id: string) => {
				await client.request('POST', record(id) + '/remind', {});
			},
			revoke: async (id: string) => {
				await client.request('POST', record(id) + '/revoke', {});
			},
			pdf: (id: string) => client.download(record(id) + '/pdf'),
		},
		userSignatureRepo: {
			get: async () => (await client.request<{ signature: Signature | null }>('GET', '/account/signature')).signature,
			set: async (signature: Signature) => {
				await client.request('PUT', '/account/signature', { signature });
			},
			remove: () => client.request<void>('DELETE', '/account/signature'),
		},
	};
}

export function receiptUncertain(error: unknown) {
	return !(error instanceof ApiError) || error.code === 'offline' || error.code === 'internal';
}
