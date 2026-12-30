import { describe, expect, it } from 'vitest';
import {
	formatAhv,
	formatChf,
	formatGln,
	formatPercent,
	formatPhone,
	formatZsr,
	isValidAhv,
	isValidZsr,
	normalizeZsr,
	parseChf,
	parsePercent,
	parsePhone,
} from '../src/formats/formats.ts';
import type { Rappen } from '../src/shared/records.ts';

describe('AHV numbers', () => {
	it.each([
		['', ''],
		['7', '7'],
		['756', '756'],
		['7561', '756.1'],
		['75612345678', '756.1234.5678'],
		['7561234567897', '756.1234.5678.97'],
		['756.1234.5678.97', '756.1234.5678.97'],
		['756 1234 5678 97', '756.1234.5678.97'],
		['1234567897', '756.1234.5678.97'],
		['75612345678971234', '756.1234.5678.97'],
	])('formats %j as %j while typing', (input, expected) => {
		expect(formatAhv(input)).toBe(expected);
	});

	it('checks the EAN-13 check digit', () => {
		expect(isValidAhv('756.9217.0769.85')).toBe(true);
		expect(isValidAhv('7569217076985')).toBe(true);
		expect(isValidAhv('756.9217.0769.86')).toBe(false);
		expect(isValidAhv('756.9217.0769')).toBe(false);
		expect(isValidAhv('123.9217.0769.85')).toBe(false);
	});
});

describe('phone numbers', () => {
	it.each([
		['079 123 45 67', 'CH', '+41791234567', 'CH', '+41 79 123 45 67'],
		['0041 79 123 45 67', 'CH', '+41791234567', 'CH', '+41 79 123 45 67'],
		['+41 (0)79 123 45 67', 'CH', '+41791234567', 'CH', '+41 79 123 45 67'],
		['044 668 18 00', 'CH', '+41446681800', 'CH', '+41 44 668 18 00'],
		['+423 234 56 78', 'CH', '+4232345678', 'LI', '+423 234 56 78'],
		['234 56 78', 'LI', '+4232345678', 'LI', '+423 234 56 78'],
		['+49 30 1234567', 'CH', '+49301234567', 'DE', '+49 301234567'],
		['030 1234567', 'DE', '+49301234567', 'DE', '+49 301234567'],
		['06 1234 5678', 'IT', '+390612345678', 'IT', '+39 0612345678'],
		['+86 10 1234 5678', 'CH', '+861012345678', null, '+861012345678'],
		['079 123', 'CH', null, null, null],
		['', 'CH', null, null, null],
	] as const)('reads %j in %s', (input, country, e164, found, shown) => {
		const parsed = parsePhone(input, country);
		expect(parsed?.e164 ?? null).toBe(e164);
		expect(parsed ? parsed.country : null).toBe(found);
		if (shown) expect(formatPhone(parsed!.e164)).toBe(shown);
	});

	it('leaves what it cannot read as typed', () => {
		expect(formatPhone(' 079 12 ')).toBe('079 12');
	});
});

describe('CHF amounts', () => {
	it.each([
		['1234,5', 123450],
		["1'234.50", 123450],
		['1’234.50', 123450],
		['CHF 12.–', 1200],
		['12.-', 1200],
		['0.05', 5],
		['-3.20', -320],
		['12.345', null],
		['zwölf', null],
		['', null],
	])('reads %j', (input, rappen) => {
		expect(parseChf(input)).toBe(rappen);
	});

	it('shows Swiss thousands separators', () => {
		expect(formatChf(123450 as Rappen)).toBe('1’234.50');
		expect(formatChf(5 as Rappen)).toBe('0.05');
		expect(formatChf(-24454 as Rappen)).toBe('−244.54');
		expect(formatChf(123456789 as Rappen)).toBe('1’234’567.89');
	});
});

describe('percentages, GLN and ZSR', () => {
	it('reads and shows percentages in hundredths', () => {
		expect(parsePercent('8,1')).toBe(810);
		expect(parsePercent('5 %')).toBe(500);
		expect(parsePercent('2.75')).toBe(275);
		expect(parsePercent('acht')).toBeNull();
		expect(formatPercent(810)).toBe('8.1');
		expect(formatPercent(500)).toBe('5');
	});

	it('keeps additional characters visible to validation and invoice export', () => {
		expect(normalizeZsr(' c.123 4567 ')).toBe('C1234567');
		expect(isValidZsr(' c.123 4567 ')).toBe(false);
		expect(formatZsr(' c.123 4567 ')).toBe('C123456');
	});

	it('keeps the digits of a GLN and the letter and digits of a ZSR', () => {
		expect(formatGln('7601 0000 0000 2')).toBe('7601000000002');
		expect(formatZsr('c 123.456')).toBe('C123456');
	});
});
