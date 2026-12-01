import { publicContract } from '@clinks/contracts/contracts';
import { createSeed } from '../seed.ts';
import { legacyGuest } from './legacy-guest.ts';
import { mockDatabase } from '../database.ts';
import { browserStorage } from '../../platform/web-storage.ts';
import { createWebPlatform } from '../../platform/web.svelte.ts';
import { ContractDemoStore, audit } from './mock-store.ts';
import { baseFromDemo } from './mock-templates.ts';
import { effectiveStatus, submitDemo, mockPdf } from './mock-signing.ts';
import { type PublicContractsRepo, PublicContractError } from './public.ts';
import type { RequestContext } from '../repository.ts';

export function publicDemoStore(localize: (k: string) => string, scope?: RequestContext) {
	const storage = browserStorage();
	return new ContractDemoStore(
		mockDatabase({
			seed: createSeed,
			storage,
			localize,
			conditions: () => ({ minLatency: 0, maxLatency: 0, offline: false, failureRate: 0 }),
		}),
		scope ?? { tenantId: () => null, actorId: () => null, can: () => false, booked: () => false, localize },
		storage,
		createWebPlatform(),
	);
}
export function publicDemo(token: string, t: (k: string) => string): PublicContractsRepo {
	const store = publicDemoStore(t);
	if (
		!store.read().contracts.some((r) => !r.legacy && r.signers.some((s) => s.kind === 'external' && s.token === token))
	)
		return legacyGuest(token, store, t);
	const error = (status: number, key: string): never => {
		throw new PublicContractError(status, t(key), key);
	};
	let proofUntil = 0;
	const authorized = () => Date.now() < proofUntil;
	function session() {
		const data = store.read(),
			row = data.contracts.find((r) => !r.legacy && r.signers.some((s) => s.kind === 'external' && s.token === token)),
			signer = row?.signers.find((s) => s.kind === 'external' && s.token === token);
		if (
			!row ||
			!signer ||
			['expired', 'revoked', 'declined'].includes(effectiveStatus(row)) ||
			Date.parse(row.expiresAt) <= Date.now()
		)
			throw new PublicContractError(410, t('error.ws.contract_link_invalid'));
		return { data, row, signer };
	}
	function ready() {
		const s = session();
		if (s.signer.status === 'waiting') error(403, 'error.forbidden');
		if (s.row.requireOtp && !authorized()) error(403, 'error.ws.contract_otp_required');
		return s;
	}
	return {
		async view() {
			const { row: r, signer: s } = session();
			if (s.status === 'waiting') return { state: 'waiting' };
			if (r.requireOtp && !authorized()) {
				const [name, domain] = (s.signerEmail ?? '').split('@');
				return {
					state: 'otp',
					otpRequired: true,
					title: r.title,
					practiceName: r.practice,
					maskedEmail: name.slice(0, 1) + '***@' + domain,
				};
			}
			if (s.signedAt) return { state: 'signed', signedAt: s.signedAt, sealedPdfAvailable: r.status === 'signed' };
			return publicContract.parse({
				state: 'ready',
				title: r.title,
				practiceName: r.practice,
				locale: r.locale,
				kind: r.kind,
				roleKey: s.roleKey,
				signerName: s.signerName,
				documentJson: r.documentJson,
				fields: r.fields,
				otherValues: Object.assign(
					{},
					...r.signers.filter((p) => p.id !== s.id && p.status === 'signed').map((p) => p.values),
				),
				signerRoles: r.signers.map((p) => ({ roleKey: p.roleKey, roleLabel: p.roleLabel, status: p.status })),
				allowRecipientDecline: r.allowDecline,
				expiresAt: r.expiresAt,
			});
		},
		async requestOtp() {
			const { data, row, signer } = session();
			if (!row.requireOtp || authorized() || signer.status === 'waiting') error(409, 'error.conflict');
			if (signer.requested && signer.requested + 60000 > Date.now()) error(429, 'error.rate_limited');
			signer.requested = Date.now();
			signer.attempts = 0;
			store.write(data);
		},
		async verifyOtp(code) {
			const { data, row, signer } = session();
			if (!row.requireOtp || signer.status === 'waiting') error(403, 'error.forbidden');
			if (authorized()) return;
			if (!signer.requested || Date.now() - signer.requested > 600000 || (signer.attempts ?? 0) >= 5)
				error(400, 'ui.ws.booking.bad_code');
			signer.attempts = (signer.attempts ?? 0) + 1;
			if (code !== '000000') {
				store.write(data);
				error(422, 'ui.ws.booking.bad_code');
			}
			proofUntil = Math.min(Date.parse(row.expiresAt), Date.now() + 2 * 60 * 60 * 1000);
			delete signer.requested;
			if (!signer.verified) {
				signer.verified = true;
				audit(row, 'otp_verified', signer.id);
			}
			store.write(data);
		},
		async submit(input) {
			const { row, signer, data } = ready();
			submitDemo(store, row, signer, input);
			store.write(data);
			return { signedAt: signer.signedAt!, sealedPdfAvailable: row.status === 'signed' };
		},
		async decline(reason) {
			const { row, signer, data } = ready();
			if (!row.allowDecline || signer.status !== 'pending') error(409, 'error.conflict');
			row.status = 'declined';
			row.declineReason = reason.trim() || null;
			signer.status = 'declined';
			audit(row, 'declined', signer.id);
			store.write(data);
		},
		async pdf(sealed) {
			const { row, signer } = ready();
			if (sealed) {
				if (row.status !== 'signed' || !signer.signedAt) error(409, 'error.conflict');
				return mockPdf(store, row);
			}
			if (row.kind !== 'pdf_overlay' || !row.templateVersionId) throw store.error();
			return baseFromDemo(store, row.templateVersionId);
		},
	};
}
