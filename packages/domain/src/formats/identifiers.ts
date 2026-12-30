import { digitsOf } from './digits.ts';

/** EAN-13 check digit over the first twelve digits: AHV numbers and GLN use it. */
function ean13CheckDigit(digits: string): number {
	const sum = [...digits.slice(0, 12)].reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0);
	return (10 - (sum % 10)) % 10;
}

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
/** GLN (EAN-13): 13 digits, starting 76 in Switzerland, with a valid check digit. */
export function isValidGln(value: string): boolean {
	if (!/^76\d{11}$/.test(value)) return false;
	return ean13CheckDigit(value) === Number(value[12]);
}

/** Drop only separators. Validation must still see every letter and digit. */
export function normalizeZsr(value: string): string {
	return value.replace(/[.\s]/g, '').toUpperCase();
}

/** ZSR number of SASIS: a letter and six digits («C123456»), dots and spaces ignored. */
export function isValidZsr(value: string): boolean {
	return /^[A-Z]\d{6}$/.test(normalizeZsr(value));
}

/** A GLN as stored: its thirteen digits. */
export function formatGln(input: string): string {
	return digitsOf(input).slice(0, 13);
}

/** A ZSR number as stored: the letter and six digits, «C123456». */
export function formatZsr(input: string): string {
	return normalizeZsr(input).slice(0, 7);
}
