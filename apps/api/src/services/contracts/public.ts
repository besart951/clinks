import { randomInt, timingSafeEqual } from 'node:crypto';
import { inScope, type Tx } from '@clinks/db/scope';
import { contractScopeAccess, type ContractFieldValues } from '@clinks/domain/contracts';
import type { PublicContract, Submit } from '@clinks/contracts/contracts';
import { ApiError, rateLimited } from '../../errors.ts';
import { hashSecret, sameBytes, uuid } from '../../crypto.ts';
import { enforceRateLimit } from '../../rate-limit.ts';
import type { Services, Caller } from '../context.ts';
import {
	auditEvent,
	canonical,
	conflict,
	invalid,
	invalidLink,
	listSigners,
	readContract,
	type ContractRow,
	type SignerRow,
} from './common.ts';
import { editorPdf } from './render.ts';
import { basePdf, sealedPdf } from './storage.ts';
import { finishSignature } from './workflow.ts';
import { contractMail, notifyPractice } from './mail.ts';

type GuestCaller = Caller & { proof?: string };
type Session = {
	otpAuthorized: boolean;
	row: ContractRow;
	signer: SignerRow;
	tokenId: string;
	hash: Uint8Array | null;
	usedAt: Date | null;
	practiceName: string;
};
function active(s: Session, now: Date) {
	if (
		s.row.expiresAt <= now ||
		['declined', 'revoked', 'expired'].includes(s.row.status) ||
		['declined', 'revoked'].includes(s.signer.status)
	)
		throw invalidLink();
}
function writable(s: Session) {
	if (s.signer.status !== 'pending' || s.usedAt || s.row.status === 'signed') throw invalidLink();
}
function verified(s: Session) {
	if (s.row.requireOtp && !s.otpAuthorized) throw new ApiError(403, 'error.ws.contract_otp_required');
}
function codeHash(services: Services, id: string, code: string) {
	return hashSecret(services.secrets.deriveToken(id + ':' + code, 'contract-otp'));
}
/** Proof stays in the tab. A successful e-mail check in the audit trail cannot authorize a different visitor. */
function sessionProof(services: Services, tokenId: string, sessionId: string, expires: number) {
	const payload = sessionId + '.' + expires;
	return payload + '.' + services.secrets.deriveToken(tokenId + ':' + payload, 'contract-otp-tab');
}
function authorized(services: Services, tokenId: string, proof = '') {
	const match = /^([a-f0-9-]{36})\.(\d{13})\.([A-Za-z0-9_-]{43})$/u.exec(proof);
	return (
		!!match &&
		Number(match[2]) > services.now().getTime() &&
		sameBytes(Buffer.from(proof), Buffer.from(sessionProof(services, tokenId, match[1], Number(match[2]))))
	);
}
export class PublicContracts {
	readonly #services: Services;
	constructor(services: Services) {
		this.#services = services;
	}
	async #session<T>(token: string, caller: GuestCaller, fn: (tx: Tx, s: Session) => Promise<T>) {
		const services = this.#services;
		enforceRateLimit(services.limiter, 'contract-link:' + (caller.ip ?? 'unknown'), 90);
		const link = await services.db
			.selectFrom('auth.oneTimeTokens')
			.select(['id', 'tenantId', 'contractSignerId'])
			.where('purpose', '=', 'contract_sign')
			.where('tokenHash', '=', hashSecret(token))
			.where('expiresAt', '>', services.now())
			.executeTakeFirst();
		if (!link?.tenantId || !link.contractSignerId) throw invalidLink();
		return inScope(services.db, { tenantId: link.tenantId, userId: null }, async (tx) => {
			const found = await tx
				.selectFrom('contractSigners')
				.select('contractId')
				.where('id', '=', link.contractSignerId!)
				.where('kind', '=', 'external')
				.executeTakeFirst();
			if (!found) throw invalidLink();
			const row = await readContract(tx, found.contractId, true);
			const signer = await tx
				.selectFrom('contractSigners')
				.selectAll()
				.where('id', '=', link.contractSignerId!)
				.executeTakeFirstOrThrow();
			const auth = await tx
				.selectFrom('auth.oneTimeTokens')
				.select(['contractSignatureHash', 'usedAt', 'expiresAt'])
				.where('id', '=', link.id)
				.executeTakeFirst();
			if (!auth || auth.expiresAt <= services.now()) throw invalidLink();
			const tenant = await tx
				.selectFrom('tenants')
				.select(['name', 'enabledModules'])
				.where('id', '=', row.tenantId)
				.executeTakeFirstOrThrow();
			const mod = contractScopeAccess[row.scope].module;
			if (mod && !tenant.enabledModules.includes(mod)) throw invalidLink();
			const s = {
				otpAuthorized: authorized(services, link.id, caller.proof),
				row,
				signer,
				tokenId: link.id,
				hash: auth.contractSignatureHash,
				usedAt: auth.usedAt,
				practiceName: tenant.name,
			};
			active(s, services.now());
			return fn(tx, s);
		});
	}
	view(token: string, caller: GuestCaller): Promise<PublicContract> {
		return this.#session(token, caller, async (tx, s) => {
			if (s.signer.status === 'waiting') return { state: 'waiting' } as const;
			if (s.row.requireOtp && !s.otpAuthorized) {
				const [local, domain] = (s.signer.signerEmail ?? '').split('@');
				return {
					state: 'otp',
					otpRequired: true,
					practiceName: s.practiceName,
					title: s.row.title,
					maskedEmail: (local?.slice(0, 1) ?? '') + '***@' + (domain ?? ''),
				} as const;
			}
			if (s.signer.signedAt)
				return {
					state: 'signed',
					signedAt: s.signer.signedAt.toISOString(),
					sealedPdfAvailable: s.row.status === 'signed',
				} as const;
			writable(s);
			const signers = await listSigners(tx, s.row.id);
			const viewed = await tx
				.selectFrom('contractAuditEvents')
				.select('id')
				.where('contractId', '=', s.row.id)
				.where('signerId', '=', s.signer.id)
				.where('eventType', '=', 'viewed')
				.executeTakeFirst();
			if (!viewed) await auditEvent(tx, s.row, 'viewed', { signerId: s.signer.id, at: this.#services.now() });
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
			} as const;
		});
	}
	requestOtp(token: string, caller: GuestCaller) {
		return this.#session(token, caller, async (tx, s) => {
			if (s.signer.status === 'waiting') throw invalidLink();
			if (!s.row.requireOtp || s.otpAuthorized) return;
			if (!s.signer.signerEmail) throw invalid();
			const now = this.#services.now();
			const previous = await tx
				.selectFrom('auth.contractOtpChallenges')
				.selectAll()
				.where('contractSignerId', '=', s.signer.id)
				.executeTakeFirst();
			const recent = previous && now.getTime() - previous.lastSentAt.getTime() < 600000;
			if (
				recent &&
				((!previous.verifiedAt && now.getTime() - previous.lastSentAt.getTime() < 60000) || previous.resendCount >= 8)
			)
				throw rateLimited();
			const id = uuid(),
				code = String(randomInt(100000, 1000000));
			const challenge = {
				id,
				tenantId: s.row.tenantId,
				contractSignerId: s.signer.id,
				otpHash: codeHash(this.#services, id, code),
				attempts: 0,
				resendCount: recent ? previous.resendCount + 1 : 0,
				lastSentAt: now,
				verifiedAt: null,
				expiresAt: new Date(Math.min(s.row.expiresAt.getTime(), now.getTime() + 600000)),
			};
			await tx
				.insertInto('auth.contractOtpChallenges')
				.values(challenge)
				.onConflict((oc) => oc.columns(['tenantId', 'contractSignerId']).doUpdateSet(challenge))
				.execute();
			await contractMail(tx, this.#services, s.row, s.signer.signerEmail, 'otp', { code });
		});
	}
	async verifyOtp(token: string, code: string, sessionId: string, caller: GuestCaller) {
		const proof = await this.#session(token, caller, async (tx, s) => {
			if (!s.row.requireOtp || s.signer.status === 'waiting') return null;
			const now = this.#services.now();
			const challenge = await tx
				.selectFrom('auth.contractOtpChallenges')
				.selectAll()
				.where('contractSignerId', '=', s.signer.id)
				.executeTakeFirst();
			if (!challenge || challenge.expiresAt <= now) return null;
			// An interrupted verification can be retried in the same tab. The consumed code no longer authorizes another tab.
			const receipt = codeHash(this.#services, challenge.id, sessionId + ':' + code);
			const verifiedAt = challenge.verifiedAt ?? now;
			if (challenge.verifiedAt) {
				if (!sameBytes(challenge.otpHash, receipt)) return null;
			} else {
				if (challenge.attempts >= 5) return null;
				const matches = sameBytes(challenge.otpHash, codeHash(this.#services, challenge.id, code));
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
			return sessionProof(this.#services, s.tokenId, sessionId, expiry);
		});
		if (!proof) throw new ApiError(400, 'error.ws.invalid_code');
		return { proof };
	}
	pdf(token: string, caller: GuestCaller, sealed: boolean) {
		return this.#session(token, caller, async (tx, s) => {
			verified(s);
			if (sealed) {
				if (!s.signer.signedAt || s.row.status !== 'signed') throw invalidLink();
				return sealedPdf(tx, this.#services, s.row);
			}
			writable(s);
			if (s.row.kind === 'editor' && s.row.snapshotJson) {
				const signers = await listSigners(tx, s.row.id);
				return editorPdf(
					{
						title: s.row.title,
						locale: s.row.locale,
						documentJson: s.row.snapshotJson,
						fields: s.row.fieldsSnapshot,
						values: Object.assign({}, ...signers.map((r) => r.fieldValues ?? {})),
						draft: true,
					},
					s.row.practiceLogoDataUrl,
				);
			}
			return basePdf(tx, this.#services, s.row);
		});
	}
	submit(token: string, input: Submit, caller: GuestCaller) {
		return this.#session(token, caller, async (tx, s) => {
			verified(s);
			const fingerprint = hashSecret(
				this.#services.secrets.deriveToken(token + ':' + canonical(input), 'contract-submit'),
			);
			if (s.signer.signedAt) {
				if (!s.hash || s.hash.byteLength !== fingerprint.byteLength || !timingSafeEqual(s.hash, fingerprint))
					throw conflict();
				return { signedAt: s.signer.signedAt.toISOString(), sealedPdfAvailable: s.row.status === 'signed' };
			}
			writable(s);
			const result = await finishSignature(tx, this.#services, s.row, s.signer, input.values, input.place, caller);
			const done = this.#services.now();
			if (done >= s.row.expiresAt) throw invalidLink();
			await tx
				.updateTable('auth.oneTimeTokens')
				.set({ usedAt: done, contractSignatureHash: fingerprint })
				.where('id', '=', s.tokenId)
				.execute();
			return result;
		});
	}
	decline(token: string, reason: string | undefined, caller: GuestCaller) {
		return this.#session(token, caller, async (tx, s) => {
			verified(s);
			writable(s);
			if (!s.row.allowRecipientDecline) throw conflict();
			const now = this.#services.now();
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
			await notifyPractice(tx, this.#services, s.row, 'declined');
		});
	}
}
export async function invalidateLinks(tx: Tx, id: string, now: Date) {
	await tx
		.updateTable('auth.oneTimeTokens')
		.set({ usedAt: now })
		.where('contractSignerId', 'in', tx.selectFrom('contractSigners').select('id').where('contractId', '=', id))
		.where('usedAt', 'is', null)
		.execute();
	await tx
		.updateTable('contractSigners')
		.set({ status: 'revoked', updatedAt: now })
		.where('contractId', '=', id)
		.where('status', 'in', ['pending', 'waiting'])
		.execute();
}
