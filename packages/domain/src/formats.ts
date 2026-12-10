/**
 * Swiss input formats in one place: what a field accepts, how it is shown while typing and how it is stored. Web
 * forms, inline fields, the API and the PDFs use the same functions, so a value looks the same everywhere.
 */
import type { Rappen } from './records.ts';
export { formatIban, isValidSwissIban } from './qr-bill.ts';
export { isValidGln, isValidZsr } from './physio-tariff.ts';

const digitsOf = (value: string) => value.replace(/\D/g, '');

/** EAN-13 check digit over the first twelve digits: AHV numbers and GLN use it. */
function ean13CheckDigit(digits: string): number {
	const sum = [...digits.slice(0, 12)].reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0);
	return (10 - (sum % 10)) % 10;
}

// ---------------------------------------------------------------------------------------------------------- AHV

/**
 * «756.1234.5678.97» from whatever was typed or pasted. Missing digits leave the number open at the end, so the
 * field can format while typing; it always starts with 756.
 */
export function formatAhv(input: string): string {
	let digits = digitsOf(input);
	// Typed without the country prefix («1234…»): it is added; «7», «75» and «756» are its beginning.
	if (digits && !'756'.startsWith(digits.slice(0, 3))) digits = '756' + digits;
	digits = digits.slice(0, 13);
	return [digits.slice(0, 3), digits.slice(3, 7), digits.slice(7, 11), digits.slice(11, 13)].filter(Boolean).join('.');
}

/** A complete AHV number: 756, ten further digits and the right check digit. */
export function isValidAhv(input: string): boolean {
	const digits = digitsOf(input);
	return /^756\d{10}$/.test(digits) && ean13CheckDigit(digits) === Number(digits[12]);
}

// -------------------------------------------------------------------------------------------------------- Phone

/**
 * Calling codes offered in the phone field: Switzerland first, then the neighbours and the countries clients
 * most often come from. Other numbers are typed with + or 00 and kept as they are.
 */
export const callingCodes = {
	CH: '41',
	LI: '423',
	DE: '49',
	AT: '43',
	FR: '33',
	IT: '39',
	ES: '34',
	PT: '351',
	NL: '31',
	BE: '32',
	LU: '352',
	GB: '44',
	IE: '353',
	US: '1',
	PL: '48',
	CZ: '420',
	SK: '421',
	HU: '36',
	SI: '386',
	HR: '385',
	BA: '387',
	RS: '381',
	ME: '382',
	MK: '389',
	AL: '355',
	GR: '30',
	TR: '90',
	RO: '40',
	BG: '359',
	UA: '380',
	SE: '46',
	NO: '47',
	DK: '45',
	FI: '358',
} as const;
export type CallingCountry = keyof typeof callingCodes;

export function isCallingCountry(value: string): value is CallingCountry {
	return Object.hasOwn(callingCodes, value);
}

/** Italy dials the leading 0 after its code; everywhere else on the list it is only the national trunk prefix. */
const keepsTrunkZero = new Set<CallingCountry>(['IT']);

/** National numbers of fixed length; other countries take 6–15 digits in all (E.164). */
const nationalLength: Partial<Record<CallingCountry, number>> = { CH: 9, LI: 7 };

export interface ParsedPhone {
	/** «+41791234567» */
	e164: string;
	/** The country from the calling code, `null` for one not on the list. */
	country: CallingCountry | null;
}

/** The country whose calling code starts the digits (longest match, so +423 is Liechtenstein, not a +42…). */
function countryOf(international: string): CallingCountry | null {
	let best: CallingCountry | null = null;
	for (const [country, code] of Object.entries(callingCodes) as [CallingCountry, string][])
		if (international.startsWith(code) && code.length > (best ? callingCodes[best].length : 0)) best = country;
	return best;
}

/**
 * Reads a phone number: «079 123 45 67» in the chosen country, or «+49 30 1234567» / «0049 …» from anywhere.
 * `null` when it cannot be a complete number.
 */
export function parsePhone(input: string, country: CallingCountry = 'CH'): ParsedPhone | null {
	// «+41 (0)79 …»: the bracketed trunk zero is not dialled from abroad.
	const trimmed = input.trim().replace(/\(0\)/, '');
	const international = trimmed.startsWith('+') || digitsOf(trimmed).startsWith('00');
	const digits = digitsOf(trimmed).replace(/^00/, '');
	if (!digits) return null;
	const full = international
		? digits
		: callingCodes[country] + (keepsTrunkZero.has(country) ? digits : digits.replace(/^0/, ''));
	const found = international ? countryOf(full) : country;
	if (full.length < 6 || full.length > 15) return null;
	if (found) {
		const expected = nationalLength[found];
		const national = full.slice(callingCodes[found].length);
		if (expected !== undefined && national.length !== expected) return null;
		if (found === 'CH' && national.startsWith('0')) return null;
	}
	return { e164: '+' + full, country: found };
}

/** «+41 79 123 45 67», «+423 234 56 78»; other countries as «+49 301234567». Unreadable input stays as typed. */
export function formatPhone(value: string): string {
	const parsed = parsePhone(value, 'CH');
	if (!parsed) return value.trim();
	const code = parsed.country ? callingCodes[parsed.country] : '';
	const national = parsed.e164.slice(1 + code.length);
	if (parsed.country === 'CH')
		return `+41 ${national.slice(0, 2)} ${national.slice(2, 5)} ${national.slice(5, 7)} ${national.slice(7)}`;
	if (parsed.country === 'LI') return `+423 ${national.slice(0, 3)} ${national.slice(3, 5)} ${national.slice(5)}`;
	return code ? `+${code} ${national}` : parsed.e164;
}

// ---------------------------------------------------------------------------------------------------------- CHF

/** Swiss thousands separator in amounts: «1’234.50». */
const group = '’';

/**
 * Reads an amount in francs as typed: «1234,5», «1'234.50», «1’234.50», «CHF 12.–», «12.-». `null` for anything
 * that is not an amount with at most two decimals.
 */
export function parseChf(input: string): Rappen | null {
	const cleaned = input
		.replace(/CHF|Fr\.?/gi, '')
		.replace(/[\s'’]/g, '')
		.replace(/[.,][-–]$/, '')
		.replace(',', '.');
	if (!/^-?\d+(\.\d{0,2})?$/.test(cleaned)) return null;
	const [francs, cents = ''] = cleaned.replace('-', '').split('.');
	const rappen = Number(francs) * 100 + Number((cents + '00').slice(0, 2));
	return (cleaned.startsWith('-') ? -rappen : rappen) as Rappen;
}

/** «1’234.50» for an amount in Rappen (the field shows CHF in front). */
export function formatChf(amount: Rappen): string {
	const sign = amount < 0 ? '−' : '';
	const absolute = Math.abs(amount);
	const francs = String(Math.floor(absolute / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, group);
	return `${sign}${francs}.${String(absolute % 100).padStart(2, '0')}`;
}

// ------------------------------------------------------------------------------------------------------ Percent

/**
 * Reads a percentage as typed («7,7», «8.1 %») into hundredths of a percent, the unit of VAT rates (810 = 8.1 %).
 * `null` for anything else.
 */
export function parsePercent(input: string): number | null {
	const cleaned = input.replace(/[\s%]/g, '').replace(',', '.');
	if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
	return Math.round(Number(cleaned) * 100);
}

/** «8.1» for 810: without the % sign, which the field shows after the value. */
export function formatPercent(hundredths: number): string {
	return String(hundredths / 100);
}

// ------------------------------------------------------------------------------------------------- GLN and ZSR

/** A GLN as stored: its thirteen digits. */
export function formatGln(input: string): string {
	return digitsOf(input).slice(0, 13);
}

/** A ZSR number as stored: the letter and six digits, «C123456». */
export function formatZsr(input: string): string {
	return input.replace(/[.\s]/g, '').toUpperCase().slice(0, 7);
}
