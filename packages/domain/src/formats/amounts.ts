import type { Rappen } from '../shared/records.ts';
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
