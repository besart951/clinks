import { publicContract } from '@clinks/contracts/contracts';
import { type PublicContractsRepo, PublicContractError } from '../../data/contracts/public-repository.ts';
import type { RequestContext } from '../../data/repository.ts';
import { publicDatabase } from '../public-database.ts';
import { mockPdf } from './record-pdf.ts';
import { effectiveStatus, submitDemo } from './signing.ts';
import type { ContractStorage } from './store.ts';
import { ContractDemoStore, audit } from './store.ts';
import { baseFromDemo } from './template-pdfs.ts';

export function publicDemoStore(resources: ContractStorage, localize: (k: string) => string, scope?: RequestContext) {
	return new ContractDemoStore(
		publicDatabase(resources.storage, localize),
		scope ?? { tenantId: () => null, actorId: () => null, can: () => false, booked: () => false, localize },
		resources,
	);
}
export function publicDemo(resources: ContractStorage, token: string, t: (k: string) => string): PublicContractsRepo {
	const store = publicDemoStore(resources, t);
	const error = (status: number, key: string): never => {
		throw new PublicContractError(status, t(key), key);
	};
	let proofUntil = 0;
	const authorized = () => Date.now() < proofUntil;
	function session() {
		const data = store.read(),
			row = data.contracts.find((r) => r.signers.some((s) => s.kind === 'external' && s.token === token)),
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
				error(400, 'error.ws.invalid_code');
			signer.attempts = (signer.attempts ?? 0) + 1;
			if (code !== '000000') {
				store.write(data);
				error(422, 'error.ws.invalid_code');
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
