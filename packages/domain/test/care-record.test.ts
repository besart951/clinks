import { describe, expect, it } from 'vitest';
import {
	isActiveMedication,
	vitalFields,
	vitalScales,
	vitalWarnings,
	woundArea,
	woundTrend,
} from '../src/spitex/care-record.ts';
import type { Timestamp } from '../src/shared/records.ts';

describe('vital warnings', () => {
	it('flags values outside the default limits', () => {
		expect(vitalWarnings({ systolic: 172, diastolic: 88, pulse: 46 })).toEqual([
			{ field: 'systolic', value: 172, limit: 160, direction: 'above' },
			{ field: 'pulse', value: 46, limit: 50, direction: 'below' },
		]);
	});

	it('uses the client limits over the defaults and ignores missing values', () => {
		const limits = { systolic: { max: 180 }, weightGrams: { min: 50_000 } };
		expect(vitalWarnings({ systolic: 172, weightGrams: 48_500, glucoseTenths: null }, limits)).toEqual([
			{ field: 'weightGrams', value: 48_500, limit: 50_000, direction: 'below' },
		]);
		expect(vitalWarnings({ systolic: 160 })).toEqual([]);
	});
});

describe('wound trend', () => {
	const at = (day: number) => `2026-11-${String(day).padStart(2, '0')}T08:00:00.000Z` as Timestamp;

	it('compares the latest area with the one before, in date order', () => {
		expect(
			woundTrend([
				{ recordedAt: at(10), lengthMm: 30, widthMm: 20 },
				{ recordedAt: at(3), lengthMm: 40, widthMm: 25 },
				{ recordedAt: at(17), lengthMm: 24, widthMm: 20 },
			]),
		).toEqual({ area: 480, previous: 600, change: -0.2 });
	});

	it('skips unmeasured entries and needs two measured ones', () => {
		expect(woundTrend([{ recordedAt: at(3), lengthMm: 10, widthMm: null }])).toBeNull();
		expect(
			woundTrend([
				{ recordedAt: at(3), lengthMm: 10, widthMm: 10 },
				{ recordedAt: at(4), lengthMm: null, widthMm: null },
			]),
		).toBeNull();
		expect(woundArea({ lengthMm: 0, widthMm: 5 })).toBe(0);
	});
});

describe('medication', () => {
	it('is given from its start until the day before it is stopped', () => {
		const medication = { validFrom: '2026-11-01', stoppedOn: '2026-11-20' } as const;
		expect(isActiveMedication(medication, '2026-10-31')).toBe(false);
		expect(isActiveMedication(medication, '2026-11-19')).toBe(true);
		expect(isActiveMedication(medication, '2026-11-20')).toBe(false);
		expect(isActiveMedication({ validFrom: '2026-11-01', stoppedOn: null }, '2030-01-01')).toBe(true);
	});
});

it('defines a whole-number storage scale for each measurement independent of warning limits', () => {
	expect(Object.keys(vitalScales)).toEqual(vitalFields);
	for (const field of vitalFields) {
		const { min, max, factor } = vitalScales[field];
		expect(Number.isInteger(factor) && factor > 0).toBe(true);
		expect(Number.isInteger(min) && Number.isInteger(max) && min < max).toBe(true);
	}
	expect(61.5 * vitalScales.weightGrams.factor).toBe(61_500);
	expect(36.7 * vitalScales.temperatureTenths.factor).toBe(367);
});
