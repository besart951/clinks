import type { Tx } from '@clinks/db/scope';
import type { Caller } from '../context.ts';
import { issueContractFromTemplate, type IssueServices } from '../contracts/issue.ts';
import { lockKey, missing } from '../contracts/common.ts';
import { bookingTemplateSigner, detachBookingTemplate } from './default-contract.ts';
import { audit } from '../audit.ts';

export type BookingContractRequest = {
	tenantId: string;
	partyId: string;
	templateId: string;
	requestId: string;
	verifiedEmail: string;
	cancellationHours: number;
};

export type IssueBookingContract = (tx: Tx, input: BookingContractRequest, caller: Caller) => Promise<string | null>;

/** The confirmation and the manual approval both use this tenant-scoped operation. */
export function bookingContractIssuer(services: IssueServices): IssueBookingContract {
	return async (tx, input, caller) => {
		await lockKey(tx, ['booking-contract', input.tenantId, input.partyId, input.templateId].join(':'));
		const existing = await tx
			.selectFrom('contracts')
			.select('id')
			.where('partyId', '=', input.partyId)
			.where('templateId', '=', input.templateId)
			.where((eb) =>
				eb.or([
					eb('status', '=', 'signed'),
					eb.and([eb('status', 'in', ['pending', 'partially_signed']), eb('expiresAt', '>', services.now())]),
				]),
			)
			.executeTakeFirst();
		if (existing) return null;
		const signer = await bookingTemplateSigner(tx, input.templateId);
		if (!signer) {
			await detachBookingTemplate(tx, input.tenantId, input.templateId, 'skipped');
			await audit(
				tx,
				{
					tenantId: input.tenantId,
					actorId: null,
					action: 'booking.contract_skipped',
					target: input.requestId,
					meta: { templateId: input.templateId },
				},
				caller,
			);
			return null;
		}
		const person = await tx
			.selectFrom('parties')
			.select('displayName')
			.where('id', '=', input.partyId)
			.where('archived', '=', false)
			.executeTakeFirst();
		if (!person) throw missing();
		const created = await issueContractFromTemplate(
			tx,
			services,
			{ tenantId: input.tenantId, userId: null, origin: 'booking' },
			{
				requestId: input.requestId,
				templateId: input.templateId,
				partyId: input.partyId,
				delivery: 'link',
				terms: signer.needsCutoff ? { 'booking.cancellationHours': String(input.cancellationHours) } : undefined,
				signers: [
					{
						roleKey: signer.key,
						signerName: person.displayName,
						signerEmail: input.verifiedEmail,
						partyId: input.partyId,
					},
				],
				linkDocument: false,
			},
			caller,
		);
		return created.links[0]?.url ?? null;
	};
}
