import { type ConfirmedBooking, type HoldInput } from '@clinks/contracts/booking';
import type { AvailabilityInput } from '@clinks/domain/booking';
import { bookingAssignees } from '@clinks/domain/booking-catalog';
import { BookingRequestError } from '../../data/booking/public.ts';
import { type PublicLanguage } from '../../data/public-language.ts';
import type { Preferences } from '../../platform/types.ts';
import {
	DemoBookingStore,
	newDemoBookingState,
	publicBookingKey,
	starterTypes,
	type DemoBookingState,
	type HeldSlots,
} from './state.ts';
import { bookingCodeAttempts, reservedTime } from '@clinks/domain/booking-reservations';

export type Hold = HeldSlots & {
	patient: HoldInput;
	id: string;
	email: string;
	attempts: number;
	sent: number;
	resends: number;
	fullName: string;
	note: string;
};
export type Booking = {
	token: string;
	holdId?: string;
	validUntil?: number;
	email?: string;
	tenant: string;
	typeId: string;
	visits: ConfirmedBooking['appointments'];
	receipt: ConfirmedBooking;
};
export type Bookings = { holds: Hold[]; bookings: Booking[] };
export function usesBookingQuota(v: Booking['visits'][number], now: number): boolean {
	return (v.status === 'planned' || v.status === 'confirmed') && Date.parse(v.startsAt) > now;
}
const demoTenant = '01904200-4910-7000-8000-000000000001';
const demoStaff = ['01904200-4910-7000-8000-000000000002', '01904200-4910-7000-8000-000000000003'];

export type BookingSource = {
	db: Pick<Preferences, 'read' | 'write'>;
	store: Pick<DemoBookingStore, 'lookup' | 'read' | 'write' | 'vacations'>;
	now: () => number;
};
export function bookingContext(lang: PublicLanguage, { db, store, now }: BookingSource) {
	function reject(status: number, key = 'error.validation'): never {
		throw new BookingRequestError(status, lang.t(key), key);
	}
	function data(): Bookings {
		return db.read<Bookings>(publicBookingKey, { holds: [], bookings: [] });
	}
	function save(d: Bookings) {
		const stamp = now();
		d.holds = d.holds.filter((h) => h.expires > stamp);
		// Only open visits need an email for the demo quota. Keep the management link usable.
		for (const booking of d.bookings) {
			if (!booking.visits.some((v) => usesBookingQuota(v, stamp))) delete booking.email;
		}
		db.write(publicBookingKey, d);
	}
	function practice(key: string) {
		if (key === 'demo-physio' && !store.read(demoTenant)) {
			const initial = newDemoBookingState(demoTenant, demoStaff, lang.t);
			initial.settings.slug = key;
			initial.types = starterTypes(lang.t);
			initial.brand = {
				name: 'Stille Physio',
				logoDataUrl: null,
				brandColor: '#17644b',
				address: { street: 'Zentralplatz', houseNumber: '1', zip: '8001', city: 'Zürich' },
				therapists: demoStaff.map((userId, i) => ({
					userId,
					displayName: ['Mia Keller', 'Jan Weber'][i],
					jobTitle: 'Physiotherapie',
					avatarColor: '#17644b',
				})),
			};
			store.write(demoTenant, initial);
		}
		const tenant = store.lookup(key);
		const s = tenant && store.read(tenant);
		if (!s || !tenant || !s.settings.enabled || !s.brand || ![s.settings.slug, s.settings.publicToken].includes(key))
			reject(404, 'error.ws.not_found');
		return { tenant, s, brand: s.brand };
	}
	function input(s: DemoBookingState, tenant: string, typeId: string, d: Bookings, skip?: string): AvailabilityInput {
		const type = s.types.find((t) => t.id === typeId && t.onlineBookable && !t.archived);
		if (!type) reject(404, 'error.ws.not_found');
		const active = d.holds
			.filter((h) => h.tenant === tenant && h.expires > now())
			.flatMap((h) => h.slots.map((slot) => reservedTime(slot, h.buffers ?? s.types.find((t) => t.id === h.typeId))));
		const visits = d.bookings
			.filter((b) => b.tenant === tenant)
			.flatMap((b) =>
				b.visits
					.filter((v) => v.appointmentId !== skip && v.status !== 'cancelled' && v.assigneeId)
					.map((v) =>
						reservedTime(
							{ ...v, assigneeId: v.assigneeId! },
							s.types.find((t) => t.id === b.typeId),
						),
					),
			);
		return {
			now: new Date(now()).toISOString(),
			settings: s.settings,
			type,
			assigneeIds: bookingAssignees(s.brand?.therapists ?? [], type.assigneeIds),
			rules: Object.entries(s.rules).flatMap(([userId, rows]) => rows.map((r) => ({ ...r, userId }))),
			overrides: s.overrides,
			busy: [...active, ...visits, ...store.vacations(tenant)],
		};
	}
	function findHold(d: Bookings, key: string, id: string) {
		const { tenant } = practice(key);
		const h = d.holds.find((h) => h.tenant === tenant && h.id === id);
		if (!h || h.expires <= now() || h.attempts >= bookingCodeAttempts) reject(410, 'ui.ws.booking.hold_expired');
		return h;
	}
	return { reject, data, save, practice, input, findHold, store, now };
}
export type BookingContext = ReturnType<typeof bookingContext>;
