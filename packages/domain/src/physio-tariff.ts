import type { PhysioTariffSettingsId } from './ids.ts';
import type { CalendarDate, Rappen, TenantOwned } from './records.ts';
import { unreachable } from './unreachable.ts';

/**
 * The Swiss tariff structure for physiotherapy valid from 1 January 2026, as the Federal Council set it in
 * Annex 2 of the Verordnung über die Festlegung und die Anpassung von Tarifstrukturen in der Krankenversicherung
 * (SR 832.102.5, AS 2025 68): session flat rates, surcharges with their allowed combinations, and fixed amounts.
 * Source: https://www.fedlex.admin.ch/eli/oce/2025/68/de (checked December 2026). A new structure was submitted
 * for 2027; when it is approved, add it here with its own validity instead of editing these numbers.
 */
export const physioCodes = [
	'7301',
	'7311',
	'7313',
	'7330',
	'7340',
	'7350',
	'7351',
	'7352',
	'7353',
	'7354',
	'7361',
	'7362',
	'7363',
] as const;
export type PhysioCode = (typeof physioCodes)[number];
export const isPhysioCode = (value: string): value is PhysioCode => (physioCodes as readonly string[]).includes(value);

/** A session flat rate (one per session), a surcharge on one, material at cost, or a fixed amount in CHF. */
export type PhysioPosition =
	| { kind: 'session'; points: number }
	| { kind: 'surcharge'; points: number; with: readonly PhysioCode[] }
	| { kind: 'material'; with: readonly PhysioCode[] }
	| { kind: 'fixed'; amount: Rappen; with: readonly PhysioCode[] };

export const physioTariff = {
	'7301': { kind: 'session', points: 48 },
	'7311': { kind: 'session', points: 77 },
	'7313': { kind: 'session', points: 77 },
	'7330': { kind: 'session', points: 25 },
	'7340': { kind: 'session', points: 22 },
	// First treatment: once per case and provider within 36 sessions, a relapse or after six months.
	'7350': { kind: 'surcharge', points: 24, with: ['7301', '7311', '7313'] },
	'7351': { kind: 'surcharge', points: 30, with: ['7311'] },
	'7352': { kind: 'surcharge', points: 19, with: ['7301', '7311', '7330'] },
	'7353': { kind: 'surcharge', points: 67, with: ['7313'] },
	// Travel: only when the physician ordered treatment at home.
	'7354': { kind: 'surcharge', points: 34, with: ['7301', '7311'] },
	'7361': { kind: 'material', with: ['7301', '7311', '7330'] },
	// Incontinence probes: once per calendar year, not together.
	'7362': { kind: 'fixed', amount: 5000, with: ['7301', '7311'] },
	'7363': { kind: 'fixed', amount: 9000, with: ['7301', '7311'] },
} as const satisfies Record<PhysioCode, PhysioPosition>;

/** Codes that may only be billed once per invoice case (7350) or calendar year (7362, 7363). */
export const firstTreatmentCode = '7350' satisfies PhysioCode;
export const probeCodes = ['7362', '7363'] as const satisfies readonly PhysioCode[];

/** The law a case is billed under; KVG and VVG use the KV tariff, the others the UV/MV/IV tariff. */
export const physioLaws = ['KVG', 'UVG', 'IVG', 'MVG', 'VVG'] as const;
export type PhysioLaw = (typeof physioLaws)[number];
export const isPhysioLaw = (value: string): value is PhysioLaw => (physioLaws as readonly string[]).includes(value);

/** Why the patient is treated (generalInvoice 5.0 `treatment/@reason`). */
export const treatmentReasons = ['disease', 'accident', 'maternity', 'prevention', 'birthdefect', 'unknown'] as const;
export type TreatmentReason = (typeof treatmentReasons)[number];
export const isTreatmentReason = (value: string): value is TreatmentReason =>
	(treatmentReasons as readonly string[]).includes(value);

/**
 * The Forum Datenaustausch tariff type of a law (Tariftyp-Liste 15.6.2026): 312 «Physiotherapie-Tarif KV»,
 * 311 «Physiotherapie-Tarif UV / MV / IV».
 */
export function physioTariffType(law: PhysioLaw): '311' | '312' {
	switch (law) {
		case 'KVG':
		case 'VVG':
			return '312';
		case 'UVG':
		case 'IVG':
		case 'MVG':
			return '311';
		default:
			return unreachable(law);
	}
}

/** A point value in thousandths of a franc (CHF 1.33 = 1330), valid in a canton from a day on. */
export type PointValue = { canton: string; value: number; validFrom: CalendarDate };

/** The point value that applies in a canton on a day: the latest one started by then. */
export function pointValueOn(values: readonly PointValue[], canton: string, day: CalendarDate): number | null {
	const valid = values
		.filter((entry) => entry.canton === canton && entry.validFrom <= day)
		.sort((a, b) => b.validFrom.localeCompare(a.validFrom));
	return valid[0]?.value ?? null;
}

/** Rounded to 5 Rappen, as every CHF amount on an invoice. */
export function roundTo5(rappen: number): Rappen {
	return Math.round(rappen / 5) * 5;
}

/** Points times point value (thousandths of a franc), in Rappen rounded to 5. */
export function pointsAmount(points: number, pointValue: number): Rappen {
	return roundTo5((points * pointValue) / 10);
}

/** The points of a code, null for material and fixed amounts. */
export function codePoints(code: PhysioCode): number | null {
	const position: PhysioPosition = physioTariff[code];
	return position.kind === 'session' || position.kind === 'surcharge' ? position.points : null;
}

/** The unit price of a code: points times value, the fixed amount, or for material the price given. */
export function codeUnitPrice(code: PhysioCode, pointValue: number, materialPrice: Rappen = 0): Rappen {
	const position: PhysioPosition = physioTariff[code];
	switch (position.kind) {
		case 'session':
		case 'surcharge':
			return pointsAmount(position.points, pointValue);
		case 'fixed':
			return position.amount;
		case 'material':
			return roundTo5(materialPrice);
		default:
			return unreachable(position);
	}
}

/** The session flat rate of a physio appointment's service. */
export function sessionCode(service: 'general' | 'complex' | 'home' | 'initial'): PhysioCode {
	return service === 'complex' ? '7311' : '7301';
}

/** What an appointment adds beyond its flat rate: the first-treatment and the home-visit surcharge. */
export function sessionSurcharges(service: 'general' | 'complex' | 'home' | 'initial'): PhysioCode[] {
	if (service === 'initial') return ['7350'];
	if (service === 'home') return ['7354'];
	return [];
}

/** GLN (EAN-13): 13 digits, starting 76 in Switzerland, with a valid check digit. */
export function isValidGln(value: string): boolean {
	if (!/^76\d{11}$/.test(value)) return false;
	const digits = [...value].map(Number);
	const sum = digits.slice(0, 12).reduce((total, digit, index) => total + digit * (index % 2 === 0 ? 1 : 3), 0);
	return (10 - (sum % 10)) % 10 === digits[12];
}

/** ZSR number of SASIS: a letter and six digits («C123456»), dots and spaces ignored. */
export function isValidZsr(value: string): boolean {
	return /^[A-Z]\d{6}$/.test(value.replace(/[.\s]/g, '').toUpperCase());
}

/** Settings › Tarifkatalog: where the practice bills, its GLN and ZSR, and the point values per canton. */
export type PhysioTariffSettings = TenantOwned<PhysioTariffSettingsId> & {
	canton: string | null;
	gln: string;
	zsr: string;
	pointValues: PointValue[];
};
