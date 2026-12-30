import { earlierSessions } from '../src/finance/physio-context.ts';
import { describe, expect, it } from 'vitest';
import {
	boundToRecipient,
	missingTariffCase,
	checkPhysioInvoice,
	sessionCount,
	tariffLineValid,
	type PhysioCheckInput,
} from '../src/finance/physio-billing.ts';
import {
	codeUnitPrice,
	isValidGln,
	isValidZsr,
	physioTariffType,
	pointValueOn,
	pointsAmount,
} from '../src/physio/physio-tariff.ts';
import type { AppointmentId, InvoiceId, PartyId, PrescriptionId, TenantId, UserId } from '../src/shared/ids.ts';
import type { InvoiceLine } from '../src/finance/invoices.ts';
import type { Prescription } from '../src/physio/physio.ts';

const therapist = 'u1' as UserId;
const line = (code: string, date = '2026-11-10', extra: Partial<InvoiceLine> = {}): InvoiceLine => {
	const points = { '7301': 48, '7311': 77, '7350': 24, '7354': 34, '7352': 19 }[code];
	return {
		description: code,
		quantity: 1,
		unitPrice: points ? pointsAmount(points, 1330) : codeUnitPrice(code as '7362', 1330),
		vatRate: 0,
		tariff: '312',
		code,
		points,
		pointValue: points ? 1330 : undefined,
		date,
		providerId: therapist,
		...extra,
	};
};
const prescription: Prescription = {
	id: 'p1' as PrescriptionId,
	tenantId: 't' as TenantId,
	revision: 1,
	createdAt: '2026-11-01T00:00:00Z',
	updatedAt: '2026-11-01T00:00:00Z',
	partyId: 'x' as PartyId,
	doctor: 'Dr. Meier',
	diagnosis: 'Lumbago',
	tariff: '7301',
	sessionsPrescribed: 9,
	issuedOn: '2026-11-02',
	validUntil: '2027-02-28',
};
const input = (overrides: Partial<PhysioCheckInput> = {}): PhysioCheckInput => ({
	physioCase: {
		law: 'KVG',
		reason: 'disease',
		prescriptionId: prescription.id,
		referrerGln: '',
		diagnosis: 'Lumbago',
		billingMode: 'tiers_garant',
		sex: 'female',
	},
	biller: {
		gln: '7601000000002',
		zsr: 'C123456',
		providers: new Map([[therapist, { gln: '7601000000019', zsr: '' }]]),
	},
	patient: { ahvNumber: '756.1234.5678.97', insuranceNumber: '80756000123', birthday: '1958-04-14' },
	prescription,
	sessionsBefore: 0,
	lines: [line('7301', '2026-11-10'), line('7350', '2026-11-10'), line('7301', '2026-11-12')],
	...overrides,
});
const checks = (value: PhysioCheckInput) =>
	checkPhysioInvoice(value).map((issue) => `${issue.severity}:${issue.check}`);

describe('physio tariff', () => {
	it('binds cases, coded lines and appointments to a recipient without requiring a case for ordinary items', () => {
		const ordinary = { description: 'Beratung', quantity: 1, unitPrice: 8500, vatRate: 0 } as const;
		const invoice = { kind: 'invoice' as const, lines: [ordinary], appointmentIds: [] };
		expect(boundToRecipient(invoice)).toBe(false);
		expect(boundToRecipient({ ...invoice, appointmentIds: ['visit' as AppointmentId] })).toBe(true);
		expect(boundToRecipient({ ...invoice, physioCase: input().physioCase })).toBe(true);
		expect(missingTariffCase(invoice)).toBe(false);
		const coded = { ...invoice, lines: [ordinary, line('7301')] };
		expect(boundToRecipient(coded)).toBe(true);
		expect(missingTariffCase(coded)).toBe(true);
		expect(missingTariffCase({ ...coded, kind: 'credit_note' })).toBe(false);
		expect(missingTariffCase({ ...coded, physioCase: input().physioCase })).toBe(false);
	});

	it('computes the amount from points and the point value, rounded to 5 Rappen', () => {
		expect(pointsAmount(48, 1330)).toBe(6385); // 63.84 → 63.85
		expect(pointsAmount(24, 1330)).toBe(3190); // 31.92 → 31.90
		expect(codeUnitPrice('7362', 1330)).toBe(5000);
	});

	it('picks the point value valid in the canton on the day', () => {
		const values = [
			{ canton: 'ZH', value: 1300, validFrom: '2025-01-01' },
			{ canton: 'ZH', value: 1330, validFrom: '2026-01-01' },
			{ canton: 'BE', value: 1280, validFrom: '2025-01-01' },
		];
		expect(pointValueOn(values, 'ZH', '2025-12-31')).toBe(1300);
		expect(pointValueOn(values, 'ZH', '2026-03-01')).toBe(1330);
		expect(pointValueOn(values, 'SO', '2026-03-01')).toBeNull();
	});

	it('maps the law to the tariff type and checks GLN and ZSR', () => {
		expect(physioTariffType('KVG')).toBe('312');
		expect(physioTariffType('UVG')).toBe('311');
		expect(isValidGln('7601000000002')).toBe(true);
		expect(isValidGln('7601000000003')).toBe(false);
		expect(isValidZsr('C 123.456')).toBe(true);
		expect(isValidZsr('123456')).toBe(false);
	});

	it('refuses lines whose points or amount do not match the tariff', () => {
		expect(tariffLineValid(line('7301'))).toBe(true);
		expect(tariffLineValid({ ...line('7301'), unitPrice: 9000 })).toBe(false);
		expect(tariffLineValid({ ...line('7301'), points: 60 })).toBe(false);
		expect(tariffLineValid({ ...line('7301'), code: '9999' })).toBe(false);
		expect(tariffLineValid({ description: 'Bericht', quantity: 1, unitPrice: 5000, vatRate: 0 })).toBe(true);
	});
});

describe('physio check before sending', () => {
	it('passes a complete invoice', () => {
		expect(checks(input())).toEqual([]);
		expect(sessionCount(input().lines)).toBe(2);
	});

	it('blocks missing practice and patient data and flags the provider line', () => {
		const result = checks(
			input({
				biller: { gln: '', zsr: '', providers: new Map() },
				patient: { ahvNumber: '123', insuranceNumber: '', birthday: null },
			}),
		);
		expect(result).toEqual(
			expect.arrayContaining([
				'error:practice_gln',
				'error:practice_zsr',
				'error:provider_gln',
				'error:insured_id',
				'warning:ahv_number',
				'error:patient_birthdate',
			]),
		);
	});

	it('holds the prescription to its dates, its start within five weeks and its sessions', () => {
		expect(checks(input({ prescription: null }))).toContain('error:prescription_missing');
		expect(checks(input({ lines: [line('7301', '2026-10-30')] }))).toContain('error:prescription_dates');
		expect(checks(input({ lines: [line('7301', '2026-12-10')] }))).toContain('warning:prescription_start');
		expect(checks(input({ sessionsBefore: 8 }))).toContain('error:sessions_exceeded');
		expect(checks(input({ sessionsBefore: 3, lines: [line('7301', '2026-12-10')] }))).not.toContain(
			'warning:prescription_start',
		);
	});

	it('applies the combination rules day by day', () => {
		expect(checks(input({ lines: [line('7354', '2026-11-10')] }))).toContain('error:surcharge_alone');
		expect(checks(input({ lines: [line('7301'), line('7311')] }))).toContain('warning:two_sessions');
		expect(
			checks(
				input({
					lines: [
						line('7301', '2026-11-10'),
						line('7350', '2026-11-10'),
						line('7301', '2026-11-12'),
						line('7350', '2026-11-12'),
					],
				}),
			),
		).toContain('error:first_treatment_twice');
		expect(
			checks(input({ lines: [line('7301'), line('7362'), line('7301', '2026-11-12'), line('7363', '2026-11-12')] })),
		).toContain('error:probes_together');
	});

	it('warns that tiers payant needs an intermediary and asks for a diagnosis', () => {
		const result = checks(input({ physioCase: { ...input().physioCase, billingMode: 'tiers_payant', diagnosis: '' } }));
		expect(result).toEqual(['warning:diagnosis', 'warning:intermediary_needed']);
	});
});

it('counts only sessions from other issued bills of the same recipient and prescription', () => {
	const { physioCase, lines } = input();
	const invoice = { id: 'current' as InvoiceId, partyId: prescription.partyId, physioCase };
	const previous = { ...invoice, id: 'first', lines, kind: 'invoice', status: 'paid' };
	expect(
		earlierSessions(invoice, [
			previous,
			{ ...previous, id: 'second', status: 'open' },
			{ ...previous, id: invoice.id },
			{ ...previous, id: 'credit', kind: 'credit' },
			{ ...previous, id: 'new', status: 'draft' },
			{ ...previous, id: 'cancel', status: 'cancelled' },
			{ ...previous, id: 'wrong', partyId: 'other' },
			{ ...previous, id: 'different', physioCase: { ...physioCase, prescriptionId: 'other' as PrescriptionId } },
			{ ...previous, id: 'ordinary', physioCase: null },
		]),
	).toBe(4);
	expect(earlierSessions({ ...invoice, physioCase: { ...physioCase, prescriptionId: null } }, [previous])).toBe(0);
});
