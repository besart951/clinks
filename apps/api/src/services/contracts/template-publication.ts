import type { VersionInput } from '@clinks/contracts/contracts';
import type { Tx } from '@clinks/db/scope';
import { acceptsVersion, type ContractTemplateKind } from '@clinks/domain/contracts';
import { ApiError } from '../../errors.ts';
import type { Services, WithSecrets } from '../context.ts';
import type { MemberScope } from '../permissions.ts';
import { conflict, digest, invalid, reserve } from './common.ts';
import { writePdf } from './storage.ts';
import { writableTemplate } from './template-changes.ts';
import { versionDto } from './template-queries.ts';
import type { ContractPdf } from '../ports/contract-pdf.ts';
export type CleanTemplatePdf = ContractPdf['clean'];
type Publisher = Pick<Services, 'now' | 'stores'> &
	WithSecrets<'seal'> & {
		clean: CleanTemplatePdf;
		published: TemplatePublished;
	};
export type TemplatePublished = (
	tx: Tx,
	tenantId: string,
	templateId: string,
	version: Pick<VersionInput, 'signerRoles' | 'documentJson'>,
) => Promise<void>;

async function prepare(kind: ContractTemplateKind, input: VersionInput, clean: CleanTemplatePdf, bytes?: Uint8Array) {
	if ((kind === 'pdf_overlay') !== !!bytes) throw invalid();
	const pdf = bytes
		? await clean(bytes).catch(() => {
				throw new ApiError(422, 'error.ws.contract_base_pdf_invalid');
			})
		: null;
	if (!acceptsVersion(kind, input, pdf?.pageCount ?? null)) throw invalid();
	return pdf;
}

async function storeBase(
	tx: Tx,
	services: Publisher,
	tenantId: string,
	id: string,
	pdf: { bytes: Uint8Array; pageCount: number },
) {
	const ref = await writePdf(tx, services, tenantId, id, 'clean-base', pdf.bytes);
	return {
		basePdfPageCount: pdf.pageCount,
		basePdfSize: pdf.bytes.length,
		basePdfObjectKey: ref.key,
		basePdfStorageId: ref.storageId,
		basePdfObjectVersion: ref.version,
		basePdfSha256: ref.sha256,
	};
}

export async function addVersion(
	tx: Tx,
	services: Publisher,
	scope: MemberScope,
	id: string,
	input: VersionInput,
	bytes?: Uint8Array,
) {
	const row = await writableTemplate(tx, scope, id);
	if (row.archived) throw conflict();
	const { requestId, ...payload } = input;
	const receipt = await reserve(tx, scope, 'version', requestId, { id, payload, hash: bytes ? digest(bytes) : null });
	if (receipt.replay)
		return versionDto(
			await tx
				.selectFrom('contractTemplateVersions')
				.selectAll()
				.where('id', '=', receipt.id)
				.executeTakeFirstOrThrow(),
		);
	// A committed request replays above, even though its publication advanced the revision.
	if (input.expectedRevision !== undefined && input.expectedRevision !== row.revision) throw conflict();
	const pdf = await prepare(row.kind, input, services.clean, bytes);
	const blob = pdf ? await storeBase(tx, services, scope.tenantId, receipt.id, pdf) : {};
	const previous = await tx
		.selectFrom('contractTemplateVersions')
		.select('versionNumber')
		.where('templateId', '=', id)
		.orderBy('versionNumber', 'desc')
		.executeTakeFirst();
	const v = await tx
		.insertInto('contractTemplateVersions')
		.values({
			id: receipt.id,
			tenantId: scope.tenantId,
			templateId: id,
			versionNumber: (previous?.versionNumber ?? 0) + 1,
			documentJson: input.documentJson,
			signerRoles: JSON.stringify(input.signerRoles),
			fields: JSON.stringify(input.fields),
			createdBy: scope.userId,
			...blob,
		})
		.returningAll()
		.executeTakeFirstOrThrow();
	await tx
		.updateTable('contractTemplates')
		.set({ currentVersionId: v.id, updatedAt: services.now(), revision: row.revision + 1 })
		.where('id', '=', id)
		.execute();
	await services.published(tx, scope.tenantId, id, v);
	return versionDto(v);
}
