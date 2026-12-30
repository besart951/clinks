import type { IssueContract } from '@clinks/contracts/contracts';
import type { Tx } from '@clinks/db/scope';
import { completeContractTerms } from '@clinks/domain/contracts';
import type { ContractPdf } from '../ports/contract-pdf.ts';
import { invalid } from './common.ts';
import type { Database } from '@clinks/db/schema';
import { contractSnapshot } from '@clinks/domain/contract-context';
import type { Selectable } from 'kysely';
import { issueContext } from './issue-context.ts';

type DocumentIssue = {
	id: string;
	template: Selectable<Database['contractTemplates']>;
	version: Selectable<Database['contractTemplateVersions']>;
	input: IssueContract;
	scope: { tenantId: string; userId: string | null };
	now: Date;
};

export async function insertContract(
	tx: Tx,
	pdf: Pick<ContractPdf, 'editor'>,
	{ id, template, version, input, scope, now }: DocumentIssue,
) {
	const doc = input.documentJsonOverride ?? version.documentJson;

	if (!completeContractTerms(doc, input.terms)) throw invalid();
	const c = await issueContext(tx, scope.tenantId, input.partyId, scope.userId, template.scope, now);
	const snapshotJson = contractSnapshot(doc, c, input.terms);
	const practiceLogoDataUrl = snapshotJson
		? (
				await pdf.editor(
					{
						title: template.title,
						locale: template.locale,
						fields: version.fields,
						documentJson: snapshotJson,
					},
					snapshotJson.attrs?.showLogo ? c.logo : null,
				)
			).logoDataUrl
		: null;

	return tx
		.insertInto('contracts')
		.values({
			id,
			tenantId: scope.tenantId,
			scope: template.scope,
			kind: template.kind,
			templateId: template.id,
			templateVersionId: version.id,
			partyId: input.partyId,
			title: template.title,
			locale: template.locale,
			signingOrder: template.signingOrder,
			requireOtp: template.requireOtp,
			allowRecipientDecline: template.allowRecipientDecline,
			snapshotJson,
			basePdfObjectKey: version.basePdfObjectKey,
			basePdfObjectVersion: version.basePdfObjectVersion,
			basePdfStorageId: version.basePdfStorageId,
			basePdfSha256: version.basePdfSha256,
			fieldsSnapshot: JSON.stringify(version.fields),
			expiresAt: new Date(now.getTime() + template.defaultExpiryHours * 3600000),
			createdBy: scope.userId,
			createdAt: now,
			linkDocumentRequested: input.linkDocument,
			practiceLogoDataUrl,
		})
		.returningAll()
		.executeTakeFirstOrThrow();
}
