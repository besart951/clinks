import type { Tx } from '@clinks/db/scope';
import { type ContractFieldValues } from '@clinks/domain/contracts';
import type { Services, WithConfig, WithSecrets } from '../context.ts';
import { storeFile } from '../documents/archive.ts';
import type { ContractPdf } from '../ports/contract-pdf.ts';
import { auditEvent, invalid, type ContractRow, type SignerRow } from './common.ts';
import { contractMail, notifyPractice } from './mail.ts';
import { basePdf, writePdf } from './storage.ts';
import { certificate } from './certificate.ts';

export type SignatureServices = { pdf: ContractPdf } & Pick<Services, 'now' | 'stores'> &
	WithConfig<'WEB_ORIGIN'> &
	WithSecrets<'deriveToken' | 'open' | 'seal'>;

async function renderContent(
	tx: Tx,
	services: Pick<SignatureServices, 'pdf' | 'stores' | 'secrets'>,
	row: ContractRow,
	signers: SignerRow[],
) {
	const values: ContractFieldValues = Object.assign({}, ...signers.map((s) => s.fieldValues ?? {}));
	const input = {
		title: row.title,
		locale: row.locale,
		fields: row.fieldsSnapshot,
		values,
		roleLabels: Object.fromEntries(signers.map((s) => [s.roleKey, s.roleLabel])),
	};

	if (row.kind !== 'editor') return services.pdf.overlay(await basePdf(tx, services, row), input);
	if (!row.snapshotJson) throw invalid();
	return (await services.pdf.editor({ ...input, documentJson: row.snapshotJson }, row.practiceLogoDataUrl)).bytes;
}

export async function seal(tx: Tx, services: SignatureServices, row: ContractRow, signers: SignerRow[], now: Date) {
	const content = await renderContent(tx, services, row, signers);
	const pdf = await services.pdf.certify(content, await certificate(tx, row, signers, now));
	const ref = await writePdf(tx, services, row.tenantId, row.id, 'sealed', pdf);
	let linkedDocumentId = null;
	if (row.linkDocumentRequested && row.createdBy && ['general', 'finance', 'hr'].includes(row.scope))
		linkedDocumentId = await storeFile(
			tx,
			services,
			{ tenantId: row.tenantId, userId: row.createdBy },
			{
				name: row.title + '.pdf',
				folder: 'Contracts',
				bytes: pdf,
				type: 'application/pdf',
				targets: [{ kind: 'party', id: row.partyId }],
				locked: true,
			},
		);
	const sealed = await tx
		.updateTable('contracts')
		.set({
			status: 'signed',
			completedAt: now,
			sealedPdfObjectKey: ref.key,
			sealedPdfStorageId: ref.storageId,
			sealedPdfObjectVersion: ref.version,
			sealedPdfSha256: ref.sha256,
			linkedDocumentId,
			revision: row.revision + 1,
			updatedAt: now,
		})
		.where('id', '=', row.id)
		.returningAll()
		.executeTakeFirstOrThrow();
	await auditEvent(tx, row, 'sealed', { at: now, meta: { sha256: ref.sha256 } });
	for (const email of new Set(signers.filter((s) => s.status === 'signed' && s.signerEmail).map((s) => s.signerEmail!)))
		await contractMail(tx, services, sealed, email, 'sealed');
	await notifyPractice(tx, services, row, 'sealed');
}
