import { newId, type TenantId, type AppointmentId, type UserId, type PartyId, type SeriesId } from '@clinks/domain/ids';
import type { HoldInput, ConfirmedBooking } from '@clinks/contracts/booking';
import type { BookingTypeView } from '@clinks/contracts/booking-admin';
import { mockDatabase, stamp, type Tables } from '../data/database.ts';
import { createSeed } from './seed.ts';
import { browserStorage } from '../platform/web-storage.ts';
function demoDatabase() {
	return mockDatabase({
		seed: createSeed,
		storage: browserStorage(),
		localize: (k) => k,
		conditions: () => ({ minLatency: 0, maxLatency: 0, offline: false, failureRate: 0 }),
	});
}
export async function applyDemoVisits(tenant: string, visits: ConfirmedBooking['appointments']) {
	const db = demoDatabase();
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
export async function recordDemoPatient(
	tenant: string,
	p: HoldInput,
	visits: ConfirmedBooking['appointments'],
	type: BookingTypeView,
) {
	const db = demoDatabase(),
		tenantId = tenant as TenantId;
	return db.request(() => {
		const existing = db
			.table('partyContactPoints')
			.find(
				(v) =>
					v.tenantId === tenantId &&
					v.channel === 'email' &&
					v.value.trim().toLowerCase() === p.email.trim().toLowerCase(),
			);
		const partyId = existing?.partyId ?? newId<PartyId>();
		let mismatch = false;
		if (!existing) {
			db.table('parties').push(
				stamp<Tables['parties']>({
					id: partyId,
					tenantId,
					kind: 'person',
					displayName: p.firstName + ' ' + p.lastName,
					language: null,
					notes: '',
					labels: [],
					newsletterConsentAt: null,
					reminders: true,
					archived: false,
				}),
			);
			db.table('partyPeople').push(
				stamp<Tables['partyPeople']>({
					id: partyId,
					tenantId,
					partyId,
					firstName: p.firstName,
					lastName: p.lastName,
					birthday: p.birthday ?? null,
					salutation: '',
					title: '',
					gender: '',
				}),
			);
		}
		if (!db.table('partyRoles').some((v) => v.tenantId === tenantId && v.partyId === partyId && v.role === 'patient'))
			db.table('partyRoles').push(
				stamp<Tables['partyRoles']>({ id: newId(), tenantId, partyId, role: 'patient', status: null }),
			);
		if (!db.table('patientFacets').some((v) => v.tenantId === tenantId && v.partyId === partyId))
			db.table('patientFacets').push(
				stamp<Tables['patientFacets']>({
					id: newId(),
					tenantId,
					partyId,
					ahvNumber: '',
					insuranceNumber: '',
					billingMode: null,
					referralNote: '',
				}),
			);
		for (const channel of ['email', 'phone'] as const) {
			const all = db
				.table('partyContactPoints')
				.filter((v) => v.tenantId === tenantId && v.partyId === partyId && v.channel === channel);
			const value = p[channel].trim();
			if (!all.some((x) => x.value.trim().toLowerCase() === value.toLowerCase())) {
				mismatch ||= all.length > 0;
				db.table('partyContactPoints').push(
					stamp<Tables['partyContactPoints']>({
						id: newId(),
						tenantId,
						partyId,
						context: 'private',
						channel,
						employmentId: null,
						label: '',
						isPrimary: !all.length,
						value,
					}),
				);
			}
		}
		const addrs = db.table('partyAddresses').filter((v) => v.tenantId === tenantId && v.partyId === partyId);
		if (
			!addrs.some(
				(v) =>
					v.street === p.address.street &&
					v.houseNumber === p.address.houseNumber &&
					v.zip === p.address.zip &&
					v.city === p.address.city,
			)
		) {
			mismatch ||= addrs.length > 0;
			db.table('partyAddresses').push(
				stamp<Tables['partyAddresses']>({
					id: newId(),
					tenantId,
					partyId,
					context: 'private',
					employmentId: null,
					isPrimary: !addrs.length,
					extra: '',
					country: 'CH',
					...p.address,
				}),
			);
		}
		const seriesId = visits.length > 1 ? newId<SeriesId>() : null;
		for (const v of visits) {
			db.table('appointments').push(
				stamp<Tables['appointments']>({
					id: v.appointmentId as AppointmentId,
					tenantId,
					partyId,
					start: v.startsAt,
					end: v.endsAt,
					assigneeId: v.assigneeId as UserId,
					kind: 'physio',
					status: v.status === 'planned' ? 'planned' : 'confirmed',
					seriesId,
					service: type.service,
					title: type.name,
					notes: p.note ?? '',
					location: '',
					billedInvoiceId: null,
					arrivalWindow: null,
					bookingSource: 'online',
					bookingTypeId: type.id,
					...(v.status === 'planned' ? { bookingApprovalStatus: 'pending' as const } : {}),
				}),
			);
		}
		return { partyId, seriesId, mismatch };
	}, ['parties', 'partyPeople', 'partyContactPoints', 'partyAddresses', 'partyRoles', 'patientFacets', 'appointments']);
}
