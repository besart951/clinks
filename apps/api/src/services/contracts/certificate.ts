import type { Tx } from '@clinks/db/scope';
import { type ContractRow, type SignerRow } from './common.ts';
import type { ContractCertificate } from '@clinks/contract-pdf';

export async function certificate(
	tx: Tx,
	row: ContractRow,
	signers: readonly SignerRow[],
	now: Date,
): Promise<ContractCertificate> {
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

	const bySigner = new Map(hashes.map((event) => [event.signerId, event.meta.signatureSha256]));
	return {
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
				signatureType: signature && typeof signature === 'object' ? signature.kind : null,
				otpVerified: !!s.otpVerifiedAt,
				signedAt: s.signedAt?.toISOString(),
				ipHash: s.ipHash,
				signatureSha256: String(bySigner.get(s.id) ?? ''),
			};
		}),
	};
}
