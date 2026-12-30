import type { Database } from '@clinks/db/schema';
import type { Tx } from '@clinks/db/scope';
import type { ContractScope, ContractTemplateKind } from '@clinks/domain/contracts';
import type { Selectable } from 'kysely';
import { missing } from './common.ts';
import { basePdf, type BasePdfReader } from './storage.ts';
export function selectTemplates(tx: Tx) {
	return tx
		.selectFrom('contractTemplates as t')
		.leftJoin('contractTemplateVersions as v', 'v.id', 't.currentVersionId')
		.select([
			't.id',
			't.scope',
			't.kind',
			't.title',
			't.starterKey',
			't.description',
			't.locale',
			't.signingOrder',
			't.requireOtp',
			't.defaultExpiryHours',
			't.allowRecipientDecline',
			't.currentVersionId',
			't.archived',
			't.revision',
			'v.versionNumber as currentVersionNumber',
		]);
}
export type TemplateFilters = { scope?: ContractScope; kind?: ContractTemplateKind; archived?: boolean };

export function listTemplates(tx: Tx, filters: TemplateFilters) {
	let q = selectTemplates(tx);
	if (filters.scope) q = q.where('t.scope', '=', filters.scope);
	if (filters.kind) q = q.where('t.kind', '=', filters.kind);
	return q
		.where('t.archived', '=', filters.archived ?? false)
		.orderBy('t.title')
		.orderBy('t.id')
		.execute();
}
export function versionDto(v: Selectable<Database['contractTemplateVersions']>) {
	const { id, templateId, versionNumber, documentJson, signerRoles, fields, basePdfPageCount, basePdfSha256 } = v;
	return { id, templateId, versionNumber, documentJson, signerRoles, fields, basePdfPageCount, basePdfSha256 };
}
export async function templateDetail(tx: Tx, id: string) {
	const row = await selectTemplates(tx).where('t.id', '=', id).executeTakeFirst();
	if (!row) throw missing();
	const v = row.currentVersionId
		? await tx
				.selectFrom('contractTemplateVersions')
				.selectAll()
				.where('id', '=', row.currentVersionId)
				.executeTakeFirst()
		: null;
	return { ...row, version: v ? versionDto(v) : null };
}
export async function getBasePdf(tx: Tx, services: BasePdfReader, templateId: string, versionId: string) {
	const v = await tx
		.selectFrom('contractTemplateVersions')
		.selectAll()
		.where('id', '=', versionId)
		.where('templateId', '=', templateId)
		.executeTakeFirst();
	if (!v) throw missing();
	return basePdf(tx, services, v);
}
