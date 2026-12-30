import type { BookingInbox } from '../../data/booking/admin.ts';
import { type RequestContext } from '../../data/repository.ts';
import { mockError } from '../repository.ts';
import type { AdminAccess, BookingDatabase } from './admin-access.ts';

export function inbox(
	{ withState, missing }: Pick<AdminAccess, 'withState' | 'missing'>,
	ctx: RequestContext,
	db: Pick<BookingDatabase, 'table'>,
): BookingInbox {
	return {
		inbox: () =>
			withState('booking.manage', (s, tenant) => {
				const appointments = new Map(
					db
						.table('appointments')
						.filter((a) => a.tenantId === tenant && a.status === 'planned')
						.map((a) => [String(a.id), a]),
				);
				return s.inbox
					.flatMap((item) => {
						const row = appointments.get(item.appointmentId);
						return row ? [{ ...item, startsAt: row.start, endsAt: row.end }] : [];
					})
					.toSorted((a, b) => a.startsAt.localeCompare(b.startsAt));
			}),
		decide: (id, approve) =>
			withState(
				'booking.manage',
				(s, tenant) => {
					const row = db.table('appointments').find((a) => a.tenantId === tenant && a.id === id);
					if (!row) throw missing();
					const decision = approve ? 'approved' : 'declined';
					if (row.bookingApprovalStatus === decision) return;
					if (!s.inbox.some((x) => x.appointmentId === id)) throw missing();
					if (row.status !== 'planned' || (row.bookingApprovalStatus && row.bookingApprovalStatus !== 'pending'))
						throw mockError(ctx, 'conflict', 'error.conflict');
					row.status = approve ? 'confirmed' : 'cancelled';
					row.bookingApprovalStatus = decision;
					row.revision++;
					s.inbox = s.inbox.filter((item) => item.appointmentId !== id);
				},
				{ appointmentId: id, status: approve ? 'confirmed' : 'cancelled' },
			),
	};
}
