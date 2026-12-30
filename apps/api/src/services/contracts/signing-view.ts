import type { PublicContract } from '@clinks/contracts/contracts';
import { type Tx } from '@clinks/db/scope';
import { type ContractFieldValues } from '@clinks/domain/contracts';
import type { ContractPdf } from '../ports/contract-pdf.ts';
import { auditEvent, invalidLink, listSigners } from './common.ts';
import { type Session, verified, writable } from './signing-links.ts';
import type { PdfReader } from './storage.ts';
import { basePdf, sealedPdf } from './storage.ts';

export async function contractView(tx: Tx, s: Session, now: Date): Promise<PublicContract> {
	if (s.signer.status === 'waiting') return { state: 'waiting' };
	if (s.row.requireOtp && !s.otpAuthorized) {
		const [local, domain] = (s.signer.signerEmail ?? '').split('@');
		return {
			state: 'otp',
			otpRequired: true,
			practiceName: s.practiceName,
			title: s.row.title,
			maskedEmail: (local?.slice(0, 1) ?? '') + '***@' + (domain ?? ''),
		};
	}
	if (s.signer.signedAt)
		return {
			state: 'signed',
			signedAt: s.signer.signedAt.toISOString(),
			sealedPdfAvailable: s.row.status === 'signed',
		};
	writable(s);
	const signers = await listSigners(tx, s.row.id);
	const viewed = await tx
		.selectFrom('contractAuditEvents')
		.select('id')
		.where('contractId', '=', s.row.id)
		.where('signerId', '=', s.signer.id)
		.where('eventType', '=', 'viewed')
		.executeTakeFirst();
	if (!viewed) await auditEvent(tx, s.row, 'viewed', { signerId: s.signer.id, at: now });
	const otherValues: ContractFieldValues = Object.assign(
		{},
		...signers
			.filter((other) => other.id !== s.signer.id && other.status === 'signed')
			.map((other) => other.fieldValues ?? {}),
	);
	return {
		state: 'ready',
		title: s.row.title,
		practiceName: s.practiceName,
		locale: s.row.locale,
		kind: s.row.kind,
		roleKey: s.signer.roleKey,
		signerName: s.signer.signerName,
		documentJson: s.row.snapshotJson,
		fields: s.row.fieldsSnapshot,
		otherValues,
		signerRoles: signers.map(({ roleKey, roleLabel, status }) => ({ roleKey, roleLabel, status })),
		allowRecipientDecline: s.row.allowRecipientDecline,
		expiresAt: s.row.expiresAt.toISOString(),
	};
}

export async function contractFile(
	tx: Tx,
	services: PdfReader & { pdf: Pick<ContractPdf, 'editor' | 'clean'> },
	s: Session,
	sealed: boolean,
) {
	verified(s);
	if (sealed) {
		if (!s.signer.signedAt || s.row.status !== 'signed') throw invalidLink();
		return sealedPdf(tx, services, s.row);
	}
	writable(s);
	if (s.row.kind === 'editor' && s.row.snapshotJson) {
		const signers = await listSigners(tx, s.row.id);
		return (
			await services.pdf.editor(
				{
					title: s.row.title,
					locale: s.row.locale,
					documentJson: s.row.snapshotJson,
					fields: s.row.fieldsSnapshot,
					values: Object.assign({}, ...signers.map((r) => r.fieldValues ?? {})),
					draft: true,
				},
				s.row.practiceLogoDataUrl,
			)
		).bytes;
	}
	return basePdf(tx, services, s.row);
}
