import { nodeContractPdf } from '../adapters/contracts/pdf.ts';
import { bookingContractIssuer } from '../services/booking/contract.ts';
import type { Services } from '../services/context.ts';
import { BookingAdmin } from '../services/booking/admin.ts';
import { BookingSchedule } from '../services/booking/schedule.ts';
import { bookingCatalog } from '../services/booking/public-catalog.ts';
import { createHold, resend, confirm } from '../services/booking/holds.ts';
import { decide, inbox } from '../services/booking/inbox.ts';
import { manage, cancel, reschedule } from '../services/booking/manage.ts';

export function bookingServices(services: Services) {
	const issueContract = bookingContractIssuer({
		config: services.config,
		now: services.now,
		stores: services.stores,
		secrets: services.secrets,
		pdf: nodeContractPdf,
	});
	const confirmation = {
		db: services.db,
		config: services.config,
		limiter: services.limiter,
		now: services.now,
		secrets: services.secrets,
		issueContract,
	};
	return {
		bookingAdmin: new BookingAdmin(services.db),
		bookingSchedule: new BookingSchedule(services.db),
		bookingCatalog: bookingCatalog(services),
		bookingInbox: { inbox: inbox.bind(null, services), decide: decide.bind(null, confirmation) },
		reservations: {
			createHold: createHold.bind(null, services),
			resend: resend.bind(null, services),
			confirm: confirm.bind(null, confirmation),
		},
		appointments: {
			manage: manage.bind(null, services),
			cancel: cancel.bind(null, services),
			reschedule: reschedule.bind(null, services),
		},
	};
}
