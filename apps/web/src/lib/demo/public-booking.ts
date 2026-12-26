import { publicDemoView } from './media-catalog.ts';
import { newId } from '@clinks/domain/ids';
import { computeDaySlots, computeMonthAvailability, suggestSeriesSlots, zurichDate } from '@clinks/domain/availability';
import type { AvailabilityInput, PublicTimeSlot } from '@clinks/domain/booking';
import {
	holdInput,
	publicBooking,
	type HoldInput,
	type ConfirmedBooking,
	type ManageBooking,
} from '@clinks/contracts/booking';
import { webLink, publicRoutes } from '@clinks/contracts/public-links';
import { browserStorage, StoragePreferences } from '../platform/web-storage.ts';
import {
	type HeldSlots,
	publicBookingKey,
	DemoBookingStore,
	newDemoBookingState,
	starterTypes,
	type DemoBookingState,
} from './booking-state.ts';
import { BookingRequestError, type PublicBookingRepository, type PublicLanguage } from '../data/public-booking.ts';

type Hold = HeldSlots & {
	patient: HoldInput;
	id: string;
	email: string;
	attempts: number;
	sent: number;
	resends: number;
	fullName: string;
	note: string;
};
type Booking = {
	token: string;
	tenant: string;
	typeId: string;
	visits: ConfirmedBooking['appointments'];
	receipt: ConfirmedBooking;
};
type Bookings = { holds: Hold[]; bookings: Booking[] };
const demoTenant = '01904200-4910-7000-8000-000000000001';
const demoStaff = ['01904200-4910-7000-8000-000000000002', '01904200-4910-7000-8000-000000000003'];
export function demoPublicBooking(lang: PublicLanguage): PublicBookingRepository {
	const storage = browserStorage();
	const db = new StoragePreferences(storage);
	const store = new DemoBookingStore(storage);

	function reject(status: number, key = 'error.validation'): never {
		throw new BookingRequestError(status, lang.t(key), key);
	}
	function data(): Bookings {
		return db.read<Bookings>(publicBookingKey, { holds: [], bookings: [] });
	}
	function save(d: Bookings) {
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
		const active = d.holds.filter((h) => h.tenant === tenant && h.expires > Date.now()).flatMap((h) => h.slots);
		const visits = d.bookings
			.filter((b) => b.tenant === tenant)
			.flatMap((b) => b.visits)
			.filter((v) => v.appointmentId !== skip && v.status !== 'cancelled');
		return {
			now: new Date().toISOString(),
			settings: s.settings,
			type,
			assigneeIds: type.assigneeIds.length ? type.assigneeIds : Object.keys(s.rules),
			rules: Object.entries(s.rules).flatMap(([userId, rows]) => rows.map((r) => ({ ...r, userId }))),
			overrides: s.overrides,
			busy: [...active, ...visits, ...store.vacations(tenant)],
		};
	}
	function select(i: AvailabilityInput, target: Pick<PublicTimeSlot, 'startsAt' | 'assigneeId'>) {
		return (
			computeDaySlots(i, zurichDate(target.startsAt), target.assigneeId).slots.find(
				(s) => s.startsAt === target.startsAt && s.assigneeId === target.assigneeId,
			) ?? reject(409, 'error.conflict')
		);
	}
	function findHold(d: Bookings, key: string, id: string) {
		const { tenant } = practice(key);
		const h = d.holds.find((h) => h.tenant === tenant && h.id === id);
		if (!h || h.expires <= Date.now() || h.attempts >= 5) reject(410, 'ui.ws.booking.hold_expired');
		return h;
	}
	function booking(token: string, d: Bookings) {
		const b = d.bookings.find((b) => b.token === token);
		if (!b) reject(404, 'error.ws.not_found');
		return b;
	}
	function visitAllowed(v: Booking['visits'][number]) {
		return v.status !== 'cancelled' && Date.parse(v.cutoffAt) > Date.now();
	}
	function manage(token: string, d: Bookings): ManageBooking {
		const b = booking(token, d);
		const s = store.read(b.tenant);
		if (!s?.brand) reject(404, 'error.ws.not_found');
		return {
			appointments: b.visits.map((v) => ({ ...v, canSelfManage: visitAllowed(v) })),
			practiceName: s.brand.name,
			phone: s.settings.publicPhone,
			slugOrToken: s.settings.slug ?? s.settings.publicToken,
			typeId: b.typeId,
		};
	}
	return {
		async details(key) {
			const { tenant, s, brand } = practice(key);
			return publicBooking.parse({
				practice: { ...brand, ...s.settings, phone: s.settings.publicPhone },
				mediaCatalogUrl: publicDemoView(db, tenant, 'physio')
					? webLink(location.href, publicRoutes.mediaCatalog(tenant, 'physio'))
					: undefined,
				bookingTypes: s.types.filter((t) => t.onlineBookable && !t.archived),
				therapists: brand.therapists.filter((t) => s.rules[t.userId]?.some((r) => r.bookableOnline)),
			});
		},
		async month(key, type, month, staff) {
			const { tenant, s } = practice(key);
			return computeMonthAvailability(input(s, tenant, type, data()), month, staff);
		},
		async series(key, series) {
			const { tenant, s } = practice(key);
			return suggestSeriesSlots(input(s, tenant, series.typeId, data()), series.first, series.rhythm, series.count);
		},
		async hold(key, payload) {
			const { tenant, s } = practice(key);
			const d = data();
			const res = holdInput.safeParse(payload);
			if (!res.success || (s.settings.requireBirthday && !payload.birthday) || payload.website) reject(422);
			const p: HoldInput = res.data;
			const i = input(s, tenant, p.typeId, d);
			if (p.slots.length > i.type.maxSeriesCount) reject(422);
			const slots: PublicTimeSlot[] = [];
			for (const picked of p.slots) {
				const next = select({ ...i, busy: [...i.busy, ...slots] }, picked);
				slots.push(next);
			}
			const now = Date.now(),
				holdId = newId<string>();
			d.holds = d.holds.filter((h) => h.expires > now);
			d.holds.push({
				patient: p,
				id: holdId,
				tenant,
				typeId: p.typeId,
				slots,
				email: p.email,
				expires: now + 600000,
				attempts: 0,
				sent: now,
				resends: 0,
				fullName: p.firstName + ' ' + p.lastName,
				note: p.note ?? '',
			});
			save(d);
			return { holdId, expiresAt: new Date(now + 600000).toISOString() };
		},
		async resend(key, id) {
			const d = data();
			const h = findHold(d, key, id);
			if (h.sent + 60000 > Date.now() || h.resends >= 2) reject(429);
			h.resends++;
			h.sent = Date.now();
			save(d);
		},
		async confirm(key, id, code) {
			const d = data();
			const h = findHold(d, key, id);
			if (code !== '000000') {
				h.attempts++;
				if (h.attempts >= 5) h.expires = 0;
				save(d);
				reject(h.attempts >= 5 ? 410 : 422, h.attempts >= 5 ? 'ui.ws.booking.hold_expired' : 'ui.ws.booking.bad_code');
			}
			const { s } = practice(key);
			if (
				h.slots.some((slot) =>
					store
						.vacations(h.tenant)
						.some(
							(v) =>
								v.assigneeId === slot.assigneeId &&
								Date.parse(v.startsAt) < Date.parse(slot.endsAt) &&
								Date.parse(v.endsAt) > Date.parse(slot.startsAt),
						),
				)
			)
				reject(409, 'error.booking.slot_unavailable');
			const token = newId<string>(),
				visits = h.slots.map((slot) => ({
					appointmentId: newId<string>(),
					...slot,
					status: s.settings.approvalMode === 'manual' ? 'planned' : 'confirmed',
					canSelfManage: true,
					cutoffAt: new Date(Date.parse(slot.startsAt) - s.settings.cancellationCutoffHours * 3600000).toISOString(),
				}));
			const type = s.types.find((t) => t.id === h.typeId)!;
			const { recordDemoPatient } = await import('./booking-patient.ts');
			const patient = await recordDemoPatient(h.tenant, h.patient, visits, type);
			let contractSignUrl: string | null = null;
			if (s.settings.defaultContractTemplateId && s.settings.approvalMode === 'instant') {
				const { issueBookingAgreement } = await import('./booking-agreement.ts');
				contractSignUrl = await issueBookingAgreement({
					cancellationHours: s.settings.cancellationCutoffHours,
					tenantId: h.tenant,
					templateId: s.settings.defaultContractTemplateId,
					patientId: patient.partyId,
					patientName: h.fullName,
					requestId: h.id,
					email: h.email,
					practiceName: s.brand!.name,
				});
			}
			if (s.settings.approvalMode === 'manual') {
				for (const v of visits)
					s.inbox.push({
						appointmentId: v.appointmentId,
						partyId: patient.partyId,
						patientName: h.fullName,
						bookingTypeName: type.name,
						startsAt: v.startsAt,
						endsAt: v.endsAt,
						seriesId: patient.seriesId,
						hasPrescription: h.patient.hasPrescription ?? null,
						payerKind: h.patient.payerKind ?? null,
						note: h.note,
						addressMismatchWarning: patient.mismatch,
					});
				store.write(h.tenant, s);
			}
			const receipt = {
				appointments: visits,
				manageUrl: webLink(location.href, publicRoutes.bookingManage(token)),
				contractSignUrl,
				approvalMode: s.settings.approvalMode,
			};
			d.bookings.push({ token, tenant: h.tenant, typeId: h.typeId, visits, receipt });
			d.holds = d.holds.filter((a) => a.id !== id);
			save(d);
			return receipt;
		},
		async manage(token) {
			return manage(token, data());
		},
		async cancel(token, id) {
			const d = data(),
				b = booking(token, d);
			const selected = b.visits.filter((v) =>
				id ? v.appointmentId === id : v.status !== 'cancelled' && Date.parse(v.startsAt) > Date.now(),
			);
			if (!selected.length || selected.some((v) => !visitAllowed(v))) reject(409, 'ui.ws.booking.cutoff');
			for (const v of selected) v.status = 'cancelled';
			await (await import('./booking-patient.ts')).applyDemoVisits(b.tenant, selected);
			save(d);
		},
		async reschedule(token, id, slot) {
			const d = data(),
				b = booking(token, d),
				v = b.visits.find((v) => v.appointmentId === id);
			if (!v || !visitAllowed(v)) reject(409, 'ui.ws.booking.cutoff');
			const s = store.read(b.tenant)!;
			const selected = select(input(s, b.tenant, b.typeId, d, id), slot);
			Object.assign(v, selected, {
				cutoffAt: new Date(Date.parse(selected.startsAt) - s.settings.cancellationCutoffHours * 3600000).toISOString(),
			});
			await (await import('./booking-patient.ts')).applyDemoVisits(b.tenant, [v]);
			save(d);
		},
	};
}
