import { MockPhysioContracts } from '../mock-physio-contracts.ts';
import { contractTextDocument } from '@clinks/domain/contracts';
import { PublicContractError, type PublicContractsRepo } from './public.ts';
import type { ContractDemoStore } from './mock-store.ts';
/** Original demo invitations only stored a token hash and their vector-only PDF. */
export function legacyGuest(token: string, store: ContractDemoStore, t: (key: string) => string): PublicContractsRepo {
	const legacy = new MockPhysioContracts(store.db, store.context, store.storage, {
		files: store.platform.files,
		locale: () => 'de-CH',
		t,
	});
	const unavailable = () => {
		throw new PublicContractError(410, t('error.ws.contract_link_invalid'));
	};
	return {
		drawnOnly: true,
		async view() {
			const row = await legacy.recipientView(token).catch(unavailable);
			if (row.signedAt) return { state: 'signed', signedAt: row.signedAt, sealedPdfAvailable: true };
			return {
				state: 'ready',
				title: row.title,
				practiceName: row.practiceName,
				locale: 'de-CH',
				kind: 'editor',
				roleKey: 'patient',
				signerName: row.patientName,
				documentJson: contractTextDocument(row.body),
				fields: [
					{
						id: 'signature',
						type: 'signature',
						roleKey: 'patient',
						label: t('ui.ws.contract.field_signature'),
						required: true,
					},
				],
				otherValues: {},
				signerRoles: [{ roleKey: 'patient', roleLabel: t('ui.ws.contract.field_signature'), status: 'pending' }],
				allowRecipientDecline: false,
				expiresAt: row.expiresAt,
			};
		},
		async submit(input) {
			const v = input.values.signature;
			if (!v || typeof v !== 'object' || v.kind !== 'drawn')
				throw new PublicContractError(422, t('ui.ws.contract.signature_required'));
			const row = await legacy.recipientView(token);
			const result = await legacy.sign({
				token,
				place: input.place,
				signerName: row.patientName,
				strokes: v.strokes,
				consent: input.consent,
			});
			return { ...result, sealedPdfAvailable: true };
		},
		pdf: () => legacy.recipientPdf(token),
		requestOtp: unavailable,
		verifyOtp: unavailable,
		decline: unavailable,
	};
}
