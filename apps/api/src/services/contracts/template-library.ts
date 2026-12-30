import type { Tx } from '@clinks/db/scope';
import type { z } from 'zod';
import type * as dto from '@clinks/contracts/contracts';
import type { AccessClaims } from '../../tokens.ts';
import { ApiError } from '../../errors.ts';
import type { Services, WithSecrets } from '../context.ts';
import { workspace, invalid } from './common.ts';
import { listTemplates, templateDetail, getBasePdf, type TemplateFilters } from './template-queries.ts';
import { createTemplate, updateTemplate, archiveTemplate } from './template-changes.ts';
import { requireTemplateEditor, seedTemplates } from './template-starters.ts';
import { addVersion, type CleanTemplatePdf, type TemplatePublished } from './template-publication.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'stores'> & WithSecrets<'open' | 'seal'>;

type DocxImporter = (bytes: Uint8Array) => Promise<z.infer<typeof dto.docxResult>>;

type TemplateConsumers = {
	cancellationHours(tx: Tx, tenantId: string): Promise<number | undefined>;
	retired(tx: Tx, tenantId: string, templateId: string): Promise<void>;
	published: TemplatePublished;
};
export function templateLibrary(
	services: Dependencies,
	files: { decode: DocxImporter; clean: CleanTemplatePdf },
	usage: TemplateConsumers,
) {
	const publisher = {
		stores: services.stores,
		secrets: services.secrets,
		now: services.now,
		clean: files.clean,
		published: usage.published,
	};

	return {
		list(claims: AccessClaims, filters: TemplateFilters) {
			return workspace(services, claims, (tx) => listTemplates(tx, filters));
		},
		create(claims: AccessClaims, input: dto.TemplateInput) {
			return workspace(services, claims, (tx, scope) => createTemplate(tx, scope, input));
		},
		detail(claims: AccessClaims, id: string) {
			return workspace(services, claims, async (tx, scope) => {
				const detail = await templateDetail(tx, id);
				const cancellationHours =
					detail.scope === 'physio' ? await usage.cancellationHours(tx, scope.tenantId) : undefined;
				return { ...detail, cancellationHours };
			});
		},
		update(claims: AccessClaims, id: string, patch: dto.TemplatePatch) {
			return workspace(services, claims, async (tx, scope) => {
				const saved = await updateTemplate(tx, scope, id, services.now(), patch);
				if (patch.archived) await usage.retired(tx, scope.tenantId, id);
				return saved;
			});
		},
		archive(claims: AccessClaims, id: string) {
			return workspace(services, claims, async (tx, scope) => {
				await archiveTemplate(tx, scope, id, services.now());
				await usage.retired(tx, scope.tenantId, id);
			});
		},
		addVersion(claims: AccessClaims, id: string, input: dto.VersionInput, bytes?: Uint8Array) {
			return workspace(services, claims, (tx, scope) => addVersion(tx, publisher, scope, id, input, bytes));
		},
		basePdf(claims: AccessClaims, id: string, versionId: string) {
			return workspace(services, claims, (tx) =>
				getBasePdf(tx, { stores: services.stores, secrets: services.secrets, pdf: files }, id, versionId),
			);
		},
		async importDocx(claims: AccessClaims, read: () => Promise<ArrayBuffer>) {
			await workspace(services, claims, requireTemplateEditor);
			const bytes = await read();
			if (bytes.byteLength > 10 * 1024 * 1024) throw invalid();
			try {
				return await files.decode(new Uint8Array(bytes));
			} catch {
				throw new ApiError(422, 'error.ws.contract_docx_invalid');
			}
		},
		seed(claims: AccessClaims, selection?: dto.StarterSelection) {
			return workspace(services, claims, (tx, scope) => seedTemplates(tx, scope, selection));
		},
	};
}
