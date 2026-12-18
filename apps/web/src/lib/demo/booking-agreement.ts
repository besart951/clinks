import { requiredContractTerms } from '@clinks/domain/contracts';
import type { TenantId, UserId } from '@clinks/domain/ids';
import { publicDemoStore } from './contracts/public.ts';
import { demoRecords } from './contracts/records.ts';
import { eligibleDemoAgreement } from './contracts/booking-templates.ts';

export interface BookingAgreementInput {
	tenantId: string;
	templateId: string;
	patientId: string;
	patientName: string;
	requestId: string;
	email: string;
	practiceName: string;
	cancellationHours: number;
}
/** Called by the verified mock hold flow only. The remote build uses the transactional server issuer. */
export async function issueBookingAgreement(input: BookingAgreementInput): Promise<string | null> {
	const localize = (key: string) => key,
		systemActor = '01904200-4910-7000-8000-0000000000fe' as UserId;
	const store = publicDemoStore(localize, {
		localize,
		tenantId: () => input.tenantId as TenantId,
		actorId: () => systemActor,
		booked: (m) => m === 'physio',
		can: (p) => p === 'physio.read' || p === 'physio.write',
	});
	const template = store.read().templates.find((t) => t.tenantId === input.tenantId && t.id === input.templateId);
	const role = template && eligibleDemoAgreement(template);
	if (!role) return null;
	const created = await demoRecords(store).issue({
		requestId: input.requestId,
		terms: requiredContractTerms(template?.version?.documentJson).includes('booking.cancellationHours')
			? { 'booking.cancellationHours': String(input.cancellationHours) }
			: undefined,
		partyId: input.patientId,
		templateId: input.templateId,
		delivery: 'link',
		linkDocument: false,
		signers: [{ roleKey: role.key, signerName: input.patientName, signerEmail: input.email }],
	});
	const data = store.read(),
		record = store.record(data, created.id, 'read'),
		recipient = record.signers.find((s) => s.roleKey === role.key);
	if (!recipient || recipient.signerEmail !== input.email) throw store.error('conflict');
	if (!recipient.verified) {
		recipient.verified = true;
		store.write(data);
	}
	return created.links.find((l) => l.roleKey === role.key)?.url ?? null;
}
