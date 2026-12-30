import type { TemplateInput, TemplatePatch } from '@clinks/contracts/contracts';
import type { Tx } from '@clinks/db/scope';
import { templateEdit } from '@clinks/domain/contracts';
import type { MemberScope } from '../permissions.ts';
import { conflict, missing, requireWrite, reserve } from './common.ts';
import { selectTemplates } from './template-queries.ts';
export async function createTemplate(tx: Tx, scope: MemberScope, input: TemplateInput) {
	await requireWrite(tx, scope, input.scope);
	const { requestId, ...metadata } = input;
	const receipt = await reserve(tx, scope, 'template', requestId, metadata);
	if (!receipt.replay)
		await tx
			.insertInto('contractTemplates')
			.values({ id: receipt.id, tenantId: scope.tenantId, ...metadata })
			.execute();
	const result = await selectTemplates(tx).where('t.id', '=', receipt.id).executeTakeFirst();
	if (!result || result.archived) throw conflict();
	return result;
}
export async function writableTemplate(tx: Tx, scope: MemberScope, id: string) {
	const row = await tx.selectFrom('contractTemplates').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
	if (!row) throw missing();
	await requireWrite(tx, scope, row.scope);
	return row;
}
export async function updateTemplate(tx: Tx, scope: MemberScope, id: string, now: Date, patch: TemplatePatch) {
	const row = await writableTemplate(tx, scope, id);
	const edit = templateEdit(row, patch);
	if (edit.kind === 'conflict') throw conflict();
	if (edit.kind === 'update') {
		await tx
			.updateTable('contractTemplates')
			.set({ ...edit.values, updatedAt: now })
			.where('id', '=', id)
			.execute();
	}
	return await selectTemplates(tx).where('t.id', '=', id).executeTakeFirstOrThrow();
}
export async function archiveTemplate(tx: Tx, scope: MemberScope, id: string, now: Date) {
	const row = await writableTemplate(tx, scope, id);
	if (!row.archived)
		await tx
			.updateTable('contractTemplates')
			.set({ archived: true, updatedAt: now, revision: row.revision + 1 })
			.where('id', '=', id)
			.execute();
}
