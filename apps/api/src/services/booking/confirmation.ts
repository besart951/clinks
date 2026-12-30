import type { BookingSettingsView } from '@clinks/contracts/booking';
import { holdInput } from '@clinks/contracts/booking';
import type { Tx } from '@clinks/db/scope';
import { audit } from '../audit.ts';
import type { Caller, Services, WithConfig, WithSecrets } from '../context.ts';
import { reserveStaff } from '../staff-lock.ts';
import { bookVisits } from './book-visits.ts';
import type { IssueBookingContract } from './contract.ts';
import { issueManagementLink } from './management-links.ts';
import { sendOutcome } from './messages.ts';
import { visitSummary } from './outcome.ts';
import { emailLimitLock, type Hold } from './reservations.ts';

type CompletionServices = Pick<Services, 'now'> & { issueContract: IssueBookingContract } & WithConfig<
		'MAIL_FROM' | 'WEB_ORIGIN'
	> &
	WithSecrets<'seal'>;
export async function complete(
	tx: Tx,
	services: CompletionServices,
	tenantId: string,
	config: BookingSettingsView,
	hold: Hold,
	caller: Caller,
) {
	const now = services.now(),
		input = holdInput.parse(hold.payloadJson);
	await emailLimitLock(tx, tenantId, hold.emailNormalized);
	await reserveStaff(
		tx,
		tenantId,
		hold.slots.map((s) => s.assigneeId),
	);

	const manual = config.approvalMode === 'manual';
	const { visits, partyId, seriesId } = await bookVisits(tx, tenantId, hold, input, manual, now);
	const first = visits[0];
	const manageUrl = await issueManagementLink(tx, services, tenantId, visits, now, seriesId);
	const contractSignUrl =
		config.defaultContractTemplateId && !manual
			? await services.issueContract(
					tx,
					{
						tenantId,
						partyId,
						templateId: config.defaultContractTemplateId,
						requestId: first.id,
						cancellationHours: config.cancellationCutoffHours,
						verifiedEmail: hold.emailNormalized,
					},
					caller,
				)
			: null;
	await sendOutcome(tx, services, {
		tenantId,
		visits,
		event: manual ? 'pending' : 'confirmed',
		email: hold.emailNormalized,
		link: manageUrl,
		contract: contractSignUrl,
	});
	await audit(tx, { tenantId, actorId: null, action: 'booking.created_online', target: first.id }, caller);
	return {
		appointments: visits.map((v) => visitSummary(v, config.cancellationCutoffHours, now)),
		manageUrl,
		contractSignUrl,
		approvalMode: config.approvalMode,
	};
}
