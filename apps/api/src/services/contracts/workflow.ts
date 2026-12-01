import { editorPdf } from './render.ts';
import type { Tx } from '@clinks/db/scope';
import {
	activeSignersForOrder,
	canSealContract,
	computeContractStatus,
	validateSignerSubmission,
	type ContractFieldValues,
} from '@clinks/domain/contracts';
import { appendAuditCertificatePage, renderOverlayContractPdf } from '@clinks/contract-pdf';
import { nodeContractAssets } from '@clinks/contract-pdf/node-assets';
import { storeFile } from '../files.ts';
import type { Caller, Services } from '../context.ts';
import {
	auditEvent,
	canonical,
	conflict,
	digest,
	invalid,
	listSigners,
	requireOpen,
	type ContractRow,
	type SignerRow,
} from './common.ts';
import { contractMail, externalDelivery, notifyPractice } from './mail.ts';
import { basePdf, writePdf } from './storage.ts';

export async function activateSigners(tx: Tx, services: Services, row: ContractRow) {
	for (const s of activeSignersForOrder(await listSigners(tx, row.id), row.signingOrder)) {
		if (s.status === 'pending') continue;
		await tx
			.updateTable('contractSigners')
			.set({ status: 'pending', updatedAt: services.now() })
			.where('id', '=', s.id)
			.execute();
		if (s.kind === 'external') {
			const now = services.now();
			if (externalDelivery(s) && (await contractMail(tx, services, row, s.signerEmail!, 'invite', { signerId: s.id })))
				await auditEvent(tx, row, 'sent', { signerId: s.id, at: now });
		}
	}
}
export async function finishSignature(
	tx: Tx,
	services: Services,
	row: ContractRow,
	signer: SignerRow,
	values: ContractFieldValues,
	place: string,
	caller: Caller,
	actorUserId?: string,
) {
	const now = services.now();
	requireOpen(row, now);
	if (signer.status !== 'pending') throw conflict();
	if (validateSignerSubmission(row.fieldsSnapshot, signer.roleKey, values).length > 0) throw invalid();
	const roleFields = row.fieldsSnapshot.filter((f) => f.roleKey === signer.roleKey && f.type === 'signature');
	const signatureSha256 = digest(canonical(roleFields.map((f) => values[f.id])));
	const ipHash = caller.ip ? services.secrets.deriveToken(caller.ip, 'contract-ip:' + row.tenantId) : null;
	const userAgentHash = services.secrets.deriveToken(caller.device, 'contract-agent:' + row.tenantId);
	await tx
		.updateTable('contractSigners')
		.set({ status: 'signed', signedAt: now, place, fieldValues: values, ipHash, userAgentHash, updatedAt: now })
		.where('id', '=', signer.id)
		.execute();
	await auditEvent(tx, row, 'signed', {
		actorUserId,
		signerId: signer.id,
		ipHash: ipHash ?? undefined,
		meta: { signatureSha256 },
		at: now,
	});
	const signers = await listSigners(tx, row.id);
	const completed = canSealContract(signers);
	if (completed) await seal(tx, services, row, signers, now);
	else {
		await tx
			.updateTable('contracts')
			.set({ status: computeContractStatus(signers), revision: row.revision + 1, updatedAt: now })
			.where('id', '=', row.id)
			.execute();
		await activateSigners(tx, services, row);
	}
	return { signedAt: now.toISOString(), sealedPdfAvailable: completed };
}
async function seal(tx: Tx, services: Services, row: ContractRow, signers: SignerRow[], now: Date) {
	const assets = await nodeContractAssets(),
		values: ContractFieldValues = Object.assign({}, ...signers.map((s) => s.fieldValues ?? {}));
	const input = {
		title: row.title,
		locale: row.locale,
		fields: row.fieldsSnapshot,
		values,
		roleLabels: Object.fromEntries(signers.map((s) => [s.roleKey, s.roleLabel])),
	};
	const document = row.snapshotJson;
	if (row.kind === 'editor' && !document) throw invalid();
	const content =
		row.kind === 'editor'
			? await editorPdf({ ...input, documentJson: document! }, row.practiceLogoDataUrl)
			: await renderOverlayContractPdf(await basePdf(tx, services, row), input, assets);
	const hashes = await tx
		.selectFrom('contractAuditEvents')
		.select(['signerId', 'meta'])
		.where('contractId', '=', row.id)
		.where('eventType', '=', 'signed')
		.execute();
	const version = row.templateVersionId
		? await tx
				.selectFrom('contractTemplateVersions')
				.select('versionNumber')
				.where('id', '=', row.templateVersionId)
				.executeTakeFirst()
		: null;
	const pdf = await appendAuditCertificatePage(
		content,
		{
			id: row.id,
			title: row.title,
			version: version?.versionNumber ?? 1,
			issuedAt: row.createdAt.toISOString(),
			completedAt: now.toISOString(),
			locale: row.locale,
			provider: 'EES / CLinks',
			signers: signers.map((s) => {
				const signature = Object.values(s.fieldValues ?? {}).find((v) => typeof v === 'object');
				return {
					role: s.roleLabel,
					name: s.signerName,
					email: s.signerEmail,
					status: s.status,
					place: s.place,
					signatureType: typeof signature === 'object' ? signature.kind : null,
					otpVerified: !!s.otpVerifiedAt,
					signedAt: s.signedAt?.toISOString(),
					ipHash: s.ipHash,
					signatureSha256: String(hashes.find((e) => e.signerId === s.id)?.meta.signatureSha256 ?? ''),
				};
			}),
		},
		assets,
	);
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
				targets: [{ kind: 'contact', id: row.partyId }],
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
export async function practiceSign(
	tx: Tx,
	services: Services,
	row: ContractRow,
	scope: { tenantId: string; userId: string },
	input: { roleKey: string; place: string; values: ContractFieldValues; useSavedSignature: boolean },
	caller: Caller,
) {
	const signer = (await listSigners(tx, row.id)).find(
		(s) => s.roleKey === input.roleKey && s.kind === 'practice' && s.userId === scope.userId,
	);
	if (!signer) throw invalid();
	const values = { ...input.values };
	if (input.useSavedSignature) {
		const saved = await tx
			.selectFrom('auth.userSavedSignatures')
			.select('signature')
			.where('userId', '=', scope.userId)
			.where('tenantId', '=', scope.tenantId)
			.executeTakeFirst();
		if (!saved) throw invalid();
		for (const f of row.fieldsSnapshot)
			if (f.roleKey === signer.roleKey && f.type === 'signature') values[f.id] = saved.signature;
	}
	if (signer.signedAt) {
		if (signer.place !== input.place || canonical(values) !== canonical(signer.fieldValues)) throw conflict();
		return { signedAt: signer.signedAt.toISOString(), sealedPdfAvailable: row.status === 'signed' };
	}
	return finishSignature(tx, services, row, signer, values, input.place, caller, scope.userId);
}
