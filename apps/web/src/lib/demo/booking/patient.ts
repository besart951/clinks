import type { ConfirmedBooking, HoldInput } from '@clinks/contracts/booking';
import type { BookingTypeView } from '@clinks/contracts/booking-admin';
import { matchBookingPatient } from '@clinks/domain/booking-patient';
import { newId, type PartyId, type TenantId } from '@clinks/domain/ids';
import { stamp, type TableReader, type TableRequest, type Tables } from '../../data/database.ts';
import { addContactPoint, updateBookingContacts } from './patient-contacts.ts';
import { addBookingVisits } from './patient-visits.ts';

function candidates(db: TableReader, tenantId: TenantId, email: string) {
	const ids = new Set(
		db
			.table('partyContactPoints')
			.filter(
				(point) =>
					point.tenantId === tenantId && point.channel === 'email' && point.value.trim().toLowerCase() === email,
			)
			.map((point) => point.partyId),
	);
	const active = new Set(
		db
			.table('parties')
			.filter((p) => p.tenantId === tenantId && !p.archived && ids.has(p.id))
			.map((p) => p.id),
	);
	return db.table('partyPeople').filter((p) => p.tenantId === tenantId && active.has(p.partyId));
}

function register(db: TableReader, tenantId: TenantId, partyId: PartyId, email: string, p: HoldInput) {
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

	addContactPoint(db, tenantId, partyId, 'email', email, true, '');
}

function ensurePatientRole(db: TableReader, tenantId: TenantId, partyId: PartyId) {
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
}

export async function recordDemoPatient(
	db: TableRequest,
	tenant: string,
	p: HoldInput,
	visits: ConfirmedBooking['appointments'],
	type: BookingTypeView,
	source: string,
) {
	const tenantId = tenant as TenantId;
	return db.request(() => {
		const email = p.email.trim().toLowerCase();
		const { existing, mismatch } = matchBookingPatient(candidates(db, tenantId, email), p);
		const partyId = existing?.partyId ?? newId<PartyId>();
		if (!existing) register(db, tenantId, partyId, email, p);
		ensurePatientRole(db, tenantId, partyId);
		const changed = updateBookingContacts(db, tenantId, partyId, p, source);
		const seriesId = addBookingVisits(db, tenantId, partyId, visits, type, p.note ?? '');
		return { partyId, seriesId, mismatch: mismatch || changed };
	}, ['parties', 'partyPeople', 'partyContactPoints', 'partyAddresses', 'partyRoles', 'patientFacets', 'appointments']);
}
