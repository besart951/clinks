import { digitsOf } from './digits.ts';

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
