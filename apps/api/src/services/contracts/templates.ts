import type { Selectable } from 'kysely';
import type { Database } from '@clinks/db/schema';
import type { Tx } from '@clinks/db/scope';
import { sanitizeBasePdf } from '@clinks/contract-pdf';
import type { StarterSelection, TemplateInput, VersionInput } from '@clinks/contracts/contracts';
import {
	bookingContractSigner,
	contractScopeAccess,
	type ContractScope,
	type ContractTemplateKind,
} from '@clinks/domain/contracts';
import { contractStarterTemplates } from '@clinks/domain/contract-starters';
import { roleGrants } from '@clinks/domain/permissions';
import { uuid } from '../../crypto.ts';
import { ApiError, forbidden } from '../../errors.ts';
import { activeRole, type MemberScope } from '../permissions.ts';
import type { Services } from '../context.ts';
import { requireWrite, missing, conflict, invalid, reserve, digest, lockKey } from './common.ts';
import { detachBookingTemplate } from '../booking/default-contract.ts';
import { basePdf, writePdf } from './storage.ts';

function selectTemplates(tx: Tx) {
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
export function listTemplates(
	tx: Tx,
	filters: { scope?: ContractScope; kind?: ContractTemplateKind; archived?: boolean },
) {
	let q = selectTemplates(tx);
	if (filters.scope) q = q.where('t.scope', '=', filters.scope);
	if (filters.kind) q = q.where('t.kind', '=', filters.kind);
	return q
		.where('t.archived', '=', filters.archived ?? false)
		.orderBy('t.title')
		.orderBy('t.id')
		.execute();
}
function versionDto(v: Selectable<Database['contractTemplateVersions']>) {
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
	const booking =
		row.scope === 'physio'
			? await tx.selectFrom('bookingSettings').select('cancellationCutoffHours').executeTakeFirst()
			: undefined;
	return { ...row, cancellationHours: booking?.cancellationCutoffHours, version: v ? versionDto(v) : null };
}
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
export async function updateTemplate(
	tx: Tx,
	scope: MemberScope,
	id: string,
	patch: Partial<Omit<TemplateInput, 'scope' | 'kind'>> & { revision: number; archived?: boolean },
) {
	const row = await writableTemplate(tx, scope, id);
	const { revision, ...metadata } = patch;
	const unchanged = Object.entries(metadata).every(([k, v]) => row[k as keyof typeof row] === v);
	const replay = unchanged && revision + 1 === row.revision;
	if (revision !== row.revision && !replay) throw conflict();
	if (!unchanged)
		await tx
			.updateTable('contractTemplates')
			.set({ ...metadata, revision: revision + 1, updatedAt: new Date() })
			.where('id', '=', id)
			.execute();
	if (metadata.archived) await detachBookingTemplate(tx, scope.tenantId, id);
	return await selectTemplates(tx).where('t.id', '=', id).executeTakeFirstOrThrow();
}
export async function archiveTemplate(tx: Tx, scope: MemberScope, id: string) {
	const row = await writableTemplate(tx, scope, id);
	if (!row.archived)
		await tx
			.updateTable('contractTemplates')
			.set({ archived: true, updatedAt: new Date(), revision: row.revision + 1 })
			.where('id', '=', id)
			.execute();
	await detachBookingTemplate(tx, scope.tenantId, id);
}
export async function addVersion(
	tx: Tx,
	services: Services,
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
	const overlay = row.kind === 'pdf_overlay';
	if (overlay !== !!bytes || overlay === !!input.documentJson || input.fields.some((f) => !!f.overlay !== overlay))
		throw invalid();
	let blob = {};
	if (bytes) {
		const result = await sanitizeBasePdf(bytes).catch(() => {
			throw new ApiError(422, 'error.ws.contract_base_pdf_invalid');
		});
		if (input.fields.some((f) => f.overlay!.pageIndex >= result.pageCount)) throw invalid();
		const ref = await writePdf(tx, services, scope.tenantId, receipt.id, 'clean-base', result.bytes);
		blob = {
			basePdfPageCount: result.pageCount,
			basePdfSize: result.bytes.length,
			basePdfObjectKey: ref.key,
			basePdfStorageId: ref.storageId,
			basePdfObjectVersion: ref.version,
			basePdfSha256: ref.sha256,
		};
	}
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
	if (!bookingContractSigner(v.signerRoles, v.documentJson)) await detachBookingTemplate(tx, scope.tenantId, id);
	return versionDto(v);
}
export async function getBasePdf(tx: Tx, services: Services, templateId: string, versionId: string) {
	const v = await tx
		.selectFrom('contractTemplateVersions')
		.selectAll()
		.where('id', '=', versionId)
		.where('templateId', '=', templateId)
		.executeTakeFirst();
	if (!v) throw missing();
	return basePdf(tx, services, v);
}
async function writableScopes(tx: Tx, scope: MemberScope) {
	const role = await activeRole(tx, scope.tenantId, scope.userId);
	const tenant = await tx
		.selectFrom('tenants')
		.select('enabledModules')
		.where('id', '=', scope.tenantId)
		.executeTakeFirstOrThrow();
	return Object.values(contractScopeAccess).filter(
		(right) => roleGrants(role, right.write) && (!right.module || tenant.enabledModules.includes(right.module)),
	);
}
export async function requireTemplateEditor(tx: Tx, scope: MemberScope) {
	if (!(await writableScopes(tx, scope)).length) throw forbidden();
}
export async function seedTemplates(tx: Tx, scope: MemberScope, selection?: StarterSelection) {
	await lockKey(tx, 'contract-starters:' + scope.tenantId);
	const rights = await writableScopes(tx, scope);
	if (!rights.length) throw forbidden();
	const existing = await tx
		.selectFrom('contractTemplates')
		.select(['starterKey', 'locale'])
		.where('starterKey', 'is not', null)
		.execute();
	const installed = new Set(existing.map((t) => t.starterKey + ':' + t.locale));
	let created = 0;
	for (const starter of contractStarterTemplates) {
		if (selection && (starter.locale !== selection.locale || !selection.keys.includes(starter.key))) continue;
		const access = contractScopeAccess[starter.scope];
		if (!rights.includes(access)) continue;
		if (installed.has(starter.key + ':' + starter.locale)) continue;
		const id = uuid(),
			version = uuid();
		await tx
			.insertInto('contractTemplates')
			.values({
				id,
				tenantId: scope.tenantId,
				title: starter.title,
				starterKey: starter.key,
				locale: starter.locale,
				kind: 'editor',
				scope: starter.scope,
				currentVersionId: version,
			})
			.execute();
		await tx
			.insertInto('contractTemplateVersions')
			.values({
				id: version,
				tenantId: scope.tenantId,
				templateId: id,
				versionNumber: 1,
				documentJson: starter.documentJson,
				signerRoles: JSON.stringify(starter.signerRoles),
				fields: JSON.stringify(starter.fields),
				createdBy: scope.userId,
			})
			.execute();
		created++;
	}
	return { created };
}
