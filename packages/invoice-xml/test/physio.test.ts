import { describe, expect, it } from 'vitest';
import type { PhysioBillingData } from '@clinks/domain/physio-billing';
import type { InvoiceId, PartyId, PrescriptionId, TenantId, UserId } from '@clinks/domain/ids';
import { physioGeneralInvoice, physioGeneralInvoiceXml } from '../src/physio.ts';

const address = { street: 'Zentralplatz', houseNumber: '1', zip: '2502', city: 'Biel/Bienne', country: 'CH' };
const therapist = '01a24b4d-0000-7000-8000-000000000001' as UserId;
export const physioData: PhysioBillingData = {
	invoice: {
		id: '01a24b4d-c08a-7596-90ab-4f2c3d1e0a77' as InvoiceId,
		number: '2026-0042',
		issueDate: '2026-11-30',
		dueDate: '2026-12-30',
		serviceFrom: '2026-11-10',
		serviceTo: '2026-11-12',
		payments: [],
		lines: [
			{
				description: 'Sitzungspauschale allgemeine Physiotherapie',
				quantity: 1,
				unitPrice: 6385,
				vatRate: 0,
				tariff: '312',
				code: '7301',
				points: 48,
				pointValue: 1330,
				date: '2026-11-10',
				providerId: therapist,
			},
			{
				description: 'Zuschlag erste Behandlung',
				quantity: 1,
				unitPrice: 3190,
				vatRate: 0,
				tariff: '312',
				code: '7350',
				points: 24,
				pointValue: 1330,
				date: '2026-11-10',
				providerId: therapist,
			},
			{
				description: 'Sitzungspauschale allgemeine Physiotherapie',
				quantity: 1,
				unitPrice: 6385,
				vatRate: 0,
				tariff: '312',
				code: '7301',
				points: 48,
				pointValue: 1330,
				date: '2026-11-12',
				providerId: therapist,
			},
		],
		physioCase: {
			law: 'KVG',
			reason: 'disease',
			prescriptionId: 'p1' as PrescriptionId,
			referrerGln: '7601000000026',
			diagnosis: 'Lumbago',
			billingMode: 'tiers_garant',
			sex: 'female',
		},
	},
	practice: { name: 'Stille Physio', address, iban: 'CH93 0076 2011 6238 5295 7', qrIban: '', paymentTermDays: 30 },
	settings: { canton: 'BE', gln: '7601000000002', zsr: 'C 123.456' },
	providers: [{ userId: therapist, firstName: 'Lea', lastName: 'Moser', gln: '7601000000019', zsr: 'D654321' }],
	patient: {
		firstName: 'Anna',
		lastName: 'Gerber',
		salutation: '',
		birthday: '1958-04-14',
		address,
		ahvNumber: '756.1234.5678.97',
		insuranceNumber: '80756000123',
	},
	insurer: { name: 'Krankenkasse Muster', address },
	prescription: {
		id: 'p1' as PrescriptionId,
		tenantId: 't' as TenantId,
		revision: 1,
		createdAt: '2026-11-01T00:00:00Z',
		updatedAt: '2026-11-01T00:00:00Z',
		partyId: 'x' as PartyId,
		doctor: 'Dr. med. Urs Meier',
		diagnosis: 'Lumbago',
		tariff: '7301',
		sessionsPrescribed: 9,
		issuedOn: '2026-11-02',
		validUntil: '2027-02-28',
	},
	sessionsBefore: 0,
};

describe('physio generalInvoice', () => {
	const input = physioGeneralInvoice(physioData, new Date('2026-11-30T10:00:00Z'));

	it('takes the practice, therapist, patient and case from the billing data', () => {
		expect(input.biller).toMatchObject({ gln: '7601000000002', zsr: 'C123456' });
		expect(input.provider).toMatchObject({ gln: '7601000000019', zsr: 'D654321' });
		expect(input.patient).toMatchObject({ gender: 'female', birthdate: '1958-04-14', ssn: '7561234567897' });
		expect(input.law).toEqual({ type: 'KVG', insuredId: '80756000123', caseDate: '2026-11-02' });
		expect(input.treatment).toMatchObject({ dateBegin: '2026-11-10', dateEnd: '2026-11-12', canton: 'BE' });
		expect(input.guid).toMatch(/^[0-9a-f]{32}$/);
	});

	it('keeps the first therapist for each service and falls back to the primary therapist', () => {
		const other = '01a24b4d-0000-7000-8000-000000000002' as UserId;
		const missing = '01a24b4d-0000-7000-8000-000000000003' as UserId;
		const [primary] = physioData.providers;
		const services = physioGeneralInvoice(
			{
				...physioData,
				providers: [primary, { ...primary, userId: other, gln: '7601000000026' }, { ...primary, gln: '7601000000033' }],
				invoice: {
					...physioData.invoice,
					lines: physioData.invoice.lines.map((line, i) => ({ ...line, providerId: [therapist, other, missing][i] })),
				},
			},
			new Date('2026-11-30T10:00:00Z'),
		).services;
		expect(services.map((s) => s.providerGln)).toEqual(['7601000000019', '7601000000026', '7601000000019']);
	});

	it('bills each line with points and point value in CHF', () => {
		expect(input.services.map((s) => [s.code, s.unit, s.unitFactor, s.amount])).toEqual([
			['7301', 48, 1.33, 63.85],
			['7350', 24, 1.33, 31.9],
			['7301', 48, 1.33, 63.85],
		]);
		expect(input.balance).toEqual({ amount: 159.6, prepaid: 0, due: 159.6 });
		expect(physioGeneralInvoiceXml(physioData, new Date('2026-11-30T10:00:00Z'))).toContain('<invoice:tiers_garant>');
	});
});
