import { addDays } from '@clinks/domain/dates';
import { type TenantId } from '@clinks/domain/ids';
import type { Party } from '@clinks/domain/party';
import type { User } from '@clinks/domain/tenancy';
import { type SeedContext, add, between, pick } from './context.ts';

export function seedPhysio(context: SeedContext, tenantId: TenantId, staff: User[], patients: Party[]) {
	const doctors = ['Dr. med. Ruth Keller', 'Dr. med. Thomas Gerber', 'Dr. med. Aylin Demir'];
	const diagnoses = [
		'Lumbalgie',
		'Status nach Knie-TEP rechts',
		'Schulterimpingement links',
		'Zervikalsyndrom',
		'Sprunggelenksdistorsion',
	];
	for (const patient of patients.slice(0, 18)) {
		const issuedOn = addDays(context.today, -between(context, 5, 60));
		add(context, 'prescriptions', {
			tenantId,
			partyId: patient.id,
			doctor: pick(context, doctors),
			diagnosis: pick(context, diagnoses),
			tariff: pick(context, ['7301', '7301', '7311', '7350'] as const),
			sessionsPrescribed: 9,
			issuedOn,
			validUntil: addDays(issuedOn, 70),
		});
		for (let session = 0; session < between(context, 1, 4); session++) {
			add(context, 'notes', {
				tenantId,
				kind: 'physio',
				partyId: patient.id,
				appointmentId: null,
				date: addDays(context.today, -session * 7 - between(context, 1, 4)),
				authorId: pick(context, staff.slice(1)).id,
				subjective: `Schmerz NRS ${between(context, 2, 6)}/10, Alltag ${context.random() < 0.5 ? 'besser' : 'unverändert'}.`,
				objective: `Beweglichkeit verbessert, Kraft M${between(context, 3, 5)}.`,
				assessment: 'Verlauf erfreulich, Belastbarkeit steigt.',
				plan: 'Heimprogramm weiterführen, nächste Sitzung Kräftigung.',
			});
		}
	}
}

/** A Swiss GLN from a running number, with its check digit (EAN-13). */
function demoGln(number: number): string {
	const base = `7601000${String(number).padStart(5, '0')}`;
	const sum = [...base].reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
	return `${base}${(10 - (sum % 10)) % 10}`;
}

/**
 * Billing by tariff for the physio practice: the catalog with the Bernese point value, GLN and ZSR of the practice
 * and its therapists, and the patients' insured numbers. Last, so the rows above keep their random values.
 */
export function seedPhysioBilling(context: SeedContext, tenantId: TenantId) {
	add(context, 'physioTariffSettings', {
		tenantId,
		canton: 'BE',
		gln: demoGln(1),
		zsr: 'C123456',
		pointValues: [
			{ canton: 'BE', value: 1110, validFrom: '2025-01-01' },
			{ canton: 'BE', value: 1130, validFrom: '2026-01-01' },
		],
	});
	context.snapshot.employeeFacets
		.filter((facet) => facet.tenantId === tenantId)
		.forEach((facet, index) => {
			facet.gln = demoGln(10 + index);
			facet.zsr = `D${String(100001 + index)}`;
		});
	context.snapshot.patientFacets
		.filter((facet) => facet.tenantId === tenantId)
		.forEach((facet, index) => {
			facet.insuranceNumber ||= `80756${String(100000 + index * 37)}`;
		});
}
