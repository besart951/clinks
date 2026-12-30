import { type Tx } from '@clinks/db/scope';
import { randomInt } from 'node:crypto';
import { sameBytes, uuid } from '../../crypto.ts';
import { rateLimited } from '../../errors.ts';
import type { Services, WithSecrets } from '../context.ts';
import { auditEvent, invalid, invalidLink } from './common.ts';
import type { ContractMailServices } from './mail.ts';
import { contractMail } from './mail.ts';
import { type Session } from './signing-links.ts';
import { codeHash, sessionProof } from './signing-proof.ts';

type Challenges = Pick<Services, 'now'> & ContractMailServices;
function lockChallenge(tx: Tx, signerId: string) {
	return tx
		.selectFrom('auth.contractOtpChallenges')
		.selectAll()
		.where('contractSignerId', '=', signerId)
		.forUpdate()
		.executeTakeFirst();
}

export async function requestCode(tx: Tx, services: Challenges, s: Session) {
	if (s.signer.status === 'waiting') throw invalidLink();
	if (!s.row.requireOtp || s.otpAuthorized) return;
	if (!s.signer.signerEmail) throw invalid();
	const now = services.now();

	const previous = await lockChallenge(tx, s.signer.id);
	if (previous && (now.getTime() - previous.lastSentAt.getTime() < 60000 || previous.resendCount >= 8))
		throw rateLimited();
	const id = uuid(),
		code = String(randomInt(100000, 1000000));
	const challenge = {
		id,
		tenantId: s.row.tenantId,
		contractSignerId: s.signer.id,
		otpHash: codeHash(services, id, code),
		attempts: 0,
		resendCount: previous ? previous.resendCount + 1 : 0,
		lastSentAt: now,
		verifiedAt: null,
		expiresAt: new Date(Math.min(s.row.expiresAt.getTime(), now.getTime() + 600000)),
	};
	await tx
		.insertInto('auth.contractOtpChallenges')
		.values(challenge)
		.onConflict((oc) => oc.columns(['tenantId', 'contractSignerId']).doUpdateSet(challenge))
		.execute();
	await contractMail(tx, services, s.row, s.signer.signerEmail, 'otp', { code });
}

export async function verifyCode(
	tx: Tx,
	services: Pick<Services, 'now'> & WithSecrets<'deriveToken'>,
	s: Session,
	code: string,
	sessionId: string,
) {
	if (!s.row.requireOtp || s.signer.status === 'waiting') return null;
	const now = services.now();

	const challenge = await lockChallenge(tx, s.signer.id);
	if (!challenge || challenge.expiresAt <= now) return null;
	// An interrupted verification can be retried in the same tab. The consumed code no longer authorizes another tab.
	const receipt = codeHash(services, challenge.id, sessionId + ':' + code);
	const verifiedAt = challenge.verifiedAt ?? now;
	if (challenge.verifiedAt) {
		if (!sameBytes(challenge.otpHash, receipt)) return null;
	} else {
		if (challenge.attempts >= 5) return null;
		const matches = sameBytes(challenge.otpHash, codeHash(services, challenge.id, code));
		await tx
			.updateTable('auth.contractOtpChallenges')
			.set({
				attempts: challenge.attempts + 1,
				...(matches ? { verifiedAt: now, otpHash: receipt } : {}),
			})
			.where('id', '=', challenge.id)
			.execute();
		if (!matches) return null;
		if (!s.signer.otpVerifiedAt && !s.signer.signedAt) {
			await tx
				.updateTable('contractSigners')
				.set({ otpVerifiedAt: now, updatedAt: now })
				.where('id', '=', s.signer.id)
				.execute();
			await auditEvent(tx, s.row, 'otp_verified', { signerId: s.signer.id, at: now });
		}
	}
	const expiry = Math.min(s.row.expiresAt.getTime(), verifiedAt.getTime() + 2 * 60 * 60 * 1000);
	return sessionProof(services, s.tokenId, sessionId, expiry);
}
