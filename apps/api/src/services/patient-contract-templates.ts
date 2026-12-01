import {
	contractTextDocument,
	type ContractDocument,
	type ContractFieldDefinition,
	type ContractSignerRole,
} from '@clinks/domain/contracts';
import { sql } from 'kysely';
import type { Tx } from '@clinks/db/scope';
import type { ContractContent } from '@clinks/contracts/physio-contracts';
import { uuid } from '../crypto.ts';
import { ApiError } from '../errors.ts';

export const patientFields: ContractFieldDefinition[] = [
	{ id: 'signature', type: 'signature', roleKey: 'patient', required: true, label: 'Unterschrift' },
	{ id: 'place', type: 'place', roleKey: 'patient', required: true, label: 'Ort' },
];
const patientRoles: ContractSignerRole[] = [
	{ key: 'patient', label: 'Patient:in', kind: 'external', order: 1, required: true },
];
export function patientText(document: ContractDocument | null) {
	return document?.content?.map((p) => p.content?.map((t) => t.text ?? '').join('') ?? '').join('\n') ?? '';
}
function query(tx: Tx) {
	return tx
		.selectFrom('contractTemplates as t')
		.innerJoin('contractTemplateVersions as v', 't.currentVersionId', 'v.id')
		.select(['t.id', 't.title', 't.revision', 'v.documentJson'])
		.where('t.scope', '=', 'physio')
		.where('t.kind', '=', 'editor')
		.where('t.archived', '=', false)
		.where(
			sql<boolean>`v.fields = ${JSON.stringify(patientFields)}::jsonb AND v.signer_roles = ${JSON.stringify(patientRoles)}::jsonb`,
		);
}
function summary(row: { id: string; title: string; revision: number; documentJson: ContractDocument | null }) {
	return { id: row.id, title: row.title, revision: row.revision, body: patientText(row.documentJson) };
}
export async function listPatientTemplates(tx: Tx) {
	return (await query(tx).orderBy('t.title').orderBy('t.id').execute()).map(summary);
}
export async function createPatientTemplate(
	tx: Tx,
	scope: { tenantId: string; userId: string },
	receipt: { id: string; replay: boolean },
	input: ContractContent,
) {
	if (receipt.replay) {
		const row = await query(tx).where('t.id', '=', receipt.id).executeTakeFirst();
		if (!row) throw new ApiError(409, 'error.conflict');
		return summary(row);
	}
	const versionId = uuid();
	await tx
		.insertInto('contractTemplates')
		.values({
			id: receipt.id,
			tenantId: scope.tenantId,
			title: input.title,
			scope: 'physio',
			kind: 'editor',
			currentVersionId: versionId,
		})
		.execute();
	await insertVersion(tx, { ...scope, templateId: receipt.id, versionId, versionNumber: 1 }, input.body);
	return { id: receipt.id, title: input.title, body: input.body, revision: 1 };
}
async function insertVersion(
	tx: Tx,
	v: { tenantId: string; userId: string; templateId: string; versionId: string; versionNumber: number },
	body: string,
) {
	await tx
		.insertInto('contractTemplateVersions')
		.values({
			id: v.versionId,
			tenantId: v.tenantId,
			templateId: v.templateId,
			createdBy: v.userId,
			versionNumber: v.versionNumber,
			documentJson: contractTextDocument(body),
			fields: JSON.stringify(patientFields),
			signerRoles: JSON.stringify(patientRoles),
		})
		.execute();
}
export async function updatePatientTemplate(
	tx: Tx,
	scope: { tenantId: string; userId: string },
	id: string,
	revision: number,
	content: ContractContent,
	now: Date,
) {
	const row = await query(tx).where('t.id', '=', id).forUpdate('t').executeTakeFirst();
	if (!row) throw new ApiError(409, 'error.conflict');
	if (row.revision !== revision) {
		if (row.revision === revision + 1 && row.title === content.title && patientText(row.documentJson) === content.body)
			return summary(row);
		throw new ApiError(409, 'error.conflict');
	}
	const versionId = uuid();
	await insertVersion(tx, { ...scope, templateId: id, versionId, versionNumber: row.revision + 1 }, content.body);
	await tx
		.updateTable('contractTemplates')
		.set({ currentVersionId: versionId, title: content.title, updatedAt: now, revision: revision + 1 })
		.where('id', '=', id)
		.execute();
	return { id, ...content, revision: revision + 1 };
}
