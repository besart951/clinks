import type { Submit } from '@clinks/contracts/contracts';
import { type Tx } from '@clinks/db/scope';
import { canonicalContractPayload } from '@clinks/domain/contracts';
import { timingSafeEqual } from 'node:crypto';
import { hashSecret } from '../../crypto.ts';
import type { Caller, Services } from '../context.ts';
import { auditEvent, conflict, invalidLink } from './common.ts';
import type { ContractMailServices } from './mail.ts';
import { notifyPractice } from './mail.ts';
import type { SignatureServices } from './sealing.ts';
import { invalidateLinks, type Session, verified, writable } from './signing-links.ts';
import { finishSignature } from './workflow.ts';

export async function signContract(
	tx: Tx,
	services: SignatureServices,
	s: Session,
	token: string,
	input: Submit,
	caller: Caller,
) {
	verified(s);
	const fingerprint = hashSecret(
		services.secrets.deriveToken(token + ':' + canonicalContractPayload(input), 'contract-submit'),
	);
	if (s.signer.signedAt) {
		if (!s.hash || s.hash.byteLength !== fingerprint.byteLength || !timingSafeEqual(s.hash, fingerprint))
			throw conflict();
		return { signedAt: s.signer.signedAt.toISOString(), sealedPdfAvailable: s.row.status === 'signed' };
	}
	writable(s);
	const result = await finishSignature(tx, services, s.row, s.signer, input.values, input.place, caller);
	const done = services.now();
	if (done >= s.row.expiresAt) throw invalidLink();
	await tx
		.updateTable('auth.oneTimeTokens')
		.set({ usedAt: done, contractSignatureHash: fingerprint })
		.where('id', '=', s.tokenId)
		.execute();
	return result;
}

export async function declineContract(
	tx: Tx,
	services: Pick<Services, 'now'> & ContractMailServices,
	s: Session,
	reason: string | undefined,
) {
	verified(s);
	writable(s);
	if (!s.row.allowRecipientDecline) throw conflict();
	const now = services.now();
	await tx
		.updateTable('contractSigners')
		.set({ status: 'declined', declinedAt: now, declineReason: reason ?? null, updatedAt: now })
		.where('id', '=', s.signer.id)
		.execute();
	await tx
		.updateTable('contracts')
		.set({
			status: 'declined',
			declinedAt: now,
			declineReason: reason ?? null,
			updatedAt: now,
			revision: s.row.revision + 1,
		})
		.where('id', '=', s.row.id)
		.execute();
	await invalidateLinks(tx, s.row.id, now);
	await auditEvent(tx, s.row, 'declined', { signerId: s.signer.id, at: now });
	await notifyPractice(tx, services, s.row, 'declined');
}
