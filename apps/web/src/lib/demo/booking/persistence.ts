import { commitRecords } from '../record-store.ts';
import type { StorageLike } from '../../data/database.ts';
import type { BookingSettingsView } from '@clinks/contracts/booking-admin';

export const publicBookingKey = 'clinks.demo.public-booking.v1';
export const routesKey = 'clinks.demo.booking.routes.v1';
export const practiceKey = (tenant: string) => 'clinks.demo.booking.v1.' + tenant;
export type Decision = { appointmentId: string; status: 'confirmed' | 'cancelled' };

type Bookings = {
	bookings: { tenant: string; visits: { appointmentId: string; status: string; canSelfManage: boolean }[] }[];
};

function updateVisit(snapshot: Bookings, tenant: string, decision: Decision) {
	for (const booking of snapshot.bookings) {
		if (booking.tenant !== tenant) continue;
		const visit = booking.visits.find((v) => v.appointmentId === decision.appointmentId);
		if (!visit) continue;
		visit.status = decision.status;
		if (visit.status === 'cancelled') visit.canSelfManage = false;
		return;
	}
}

/** A failed quota check on any item restores the other partitions before returning. */
export function persistBooking(
	storage: StorageLike,
	tenant: string,
	state: { settings: BookingSettingsView },
	decision?: Decision,
) {
	const changes = new Map<string, string>();
	const raw = storage.getItem(routesKey);
	const routes: Record<string, string[]> = raw ? JSON.parse(raw) : {};
	const { publicToken, slug } = state.settings;
	routes[tenant] = slug ? [publicToken, slug] : [publicToken];
	changes.set(routesKey, JSON.stringify(routes));
	if (decision) {
		const raw = storage.getItem(publicBookingKey);
		if (raw) {
			const snapshot: Bookings = JSON.parse(raw);
			updateVisit(snapshot, tenant, decision);
			changes.set(publicBookingKey, JSON.stringify(snapshot));
		}
	}
	changes.set(practiceKey(tenant), JSON.stringify(state));

	commitRecords(storage, changes);
}
