import { newId, type TenantId, type AppointmentId, type UserId, type PartyId, type SeriesId } from '@clinks/domain/ids';
import type { ConfirmedBooking } from '@clinks/contracts/booking';
import type { BookingTypeView } from '@clinks/contracts/booking-admin';
import { stamp, type Tables, type TableReader, type TableRequest } from '../../data/database.ts';

export async function applyDemoVisits(db: TableRequest, tenant: string, visits: ConfirmedBooking['appointments']) {
	await db.request(() => {
		for (const v of visits) {
			const row = db.table('appointments').find((a) => a.tenantId === tenant && a.id === v.appointmentId);
			if (row) {
				row.start = v.startsAt;
				row.end = v.endsAt;
				row.assigneeId = v.assigneeId as UserId | null;
				row.status = v.status === 'cancelled' ? 'cancelled' : v.status === 'planned' ? 'planned' : 'confirmed';
				row.revision++;
			}
		}
	}, ['appointments']);
}

export function addBookingVisits(
	db: TableReader,
	tenantId: TenantId,
	partyId: PartyId,
	visits: ConfirmedBooking['appointments'],
	type: BookingTypeView,
	note: string,
) {
	const seriesId = visits.length > 1 ? newId<SeriesId>() : null;
	for (const v of visits) {
		db.table('appointments').push(
			stamp<Tables['appointments']>({
				id: v.appointmentId as AppointmentId,
				tenantId,
				partyId,
				start: v.startsAt,
				end: v.endsAt,
				assigneeId: v.assigneeId as UserId | null,
				kind: 'physio',
				status: v.status === 'planned' ? 'planned' : 'confirmed',
				seriesId,
				service: type.service,
				title: type.name,
				notes: note,
				location: '',
				billedInvoiceId: null,
				arrivalWindow: null,
				bookingSource: 'online',
				bookingTypeId: type.id,
				...(v.status === 'planned' ? { bookingApprovalStatus: 'pending' as const } : {}),
			}),
		);
	}
	return seriesId;
}
