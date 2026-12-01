import { describe, it, expect } from 'vitest';
import type { AvailabilityInput, AvailabilityOverride } from '../src/booking.ts';
import {
	computeDaySlots,
	computeMonthAvailability,
	suggestSeriesSlots,
	detectOverrideConflicts,
} from '../src/availability.ts';
import { swissPublicHolidays } from '../src/swiss-holidays.ts';
import { buildAppointmentIcs } from '../src/ics.ts';
const type = {
	durationMinutes: 30,
	bufferBeforeMinutes: 0,
	bufferAfterMinutes: 0,
	allowSeries: true,
	maxSeriesCount: 6,
};
const rule = { weekday: 1, startMinute: 480, endMinute: 540, validFrom: null, validUntil: null, bookableOnline: true };
const input: AvailabilityInput = {
	now: '2026-03-30T00:00:00Z',
	settings: {
		minNoticeMinutes: 0,
		slotStepMinutes: 15,
		maxHorizonDays: 40,
		canton: null,
		autoBlockCantonHolidays: false,
	},
	type,
	assigneeIds: ['b', 'a'],
	rules: [
		{ ...rule, userId: 'b' },
		{ ...rule, userId: 'a' },
	],
	overrides: [],
	busy: [],
};
const override: AvailabilityOverride = {
	kind: 'vacation',
	startsOn: '2026-03-30',
	endsOn: '2026-04-06',
	userId: 'a',
	startMinute: null,
	endMinute: null,
	label: 'Sensible persönliche Information',
};
describe('local public availability', () => {
	it('selects deterministically across staff, supports disjoint shifts and protects personal leave', () => {
		expect(computeDaySlots(input, '2026-03-30').slots.map((s) => s.assigneeId)).toEqual(['a', 'a', 'a']);
		const state = {
			...input,
			overrides: [override],
			rules: [...input.rules, { ...rule, userId: 'b', startMinute: 900, endMinute: 930 }],
		};
		const earliest = computeDaySlots(state, '2026-03-30');
		expect(earliest.slots.map((s) => s.assigneeId)).toEqual(['b', 'b', 'b', 'b']);
		expect(earliest.status).toBe('good');
		expect(earliest.slots.at(-1)?.period).toBe('evening');
		const personal = computeDaySlots(state, '2026-03-30', 'a');
		expect(personal.status).toBe('closed');
		expect(JSON.stringify(personal)).not.toContain(override.label);
	});
	it('uses elapsed instants on both Swiss DST transitions and skips non-existent times', () => {
		const state = {
			...input,
			now: '2026-03-28T00:00Z',
			rules: [{ ...rule, userId: 'a', weekday: 7, startMinute: 60, endMinute: 240 }],
		};
		const spring = computeDaySlots(state, '2026-03-29').slots;
		expect(spring).toHaveLength(7);
		const gap = computeDaySlots({ ...state, rules: [{ ...state.rules[0], startMinute: 120 }] }, '2026-03-29').slots;
		expect(gap[0].startsAt).toBe('2026-03-29T01:00:00.000Z');
		expect(spring[0].startsAt).toBe('2026-03-29T00:00:00.000Z');
		const autumn = computeDaySlots({ ...state, now: '2026-10-24T00:00Z' }, '2026-10-25').slots;
		expect(autumn).toHaveLength(15);
		expect(new Set(autumn.map((s) => s.startsAt)).size).toBe(15);
	});
	it('honours preparation and cleanup, cancelled visits, and the next date across months', () => {
		const state = {
			...input,
			type: { ...type, bufferAfterMinutes: 15 },
			busy: [{ assigneeId: 'a', startsAt: '2026-03-30T06:35Z', endsAt: '2026-03-30T07:00Z' }],
		};
		expect(computeDaySlots(state, '2026-03-30', 'a').slots).toHaveLength(0);
		expect(
			computeDaySlots({ ...state, busy: state.busy.map((a) => ({ ...a, status: 'cancelled' })) }, '2026-03-30', 'a')
				.slots,
		).toHaveLength(2);
		expect(
			computeMonthAvailability(
				{ ...input, overrides: [{ ...override, kind: 'practice_holiday', userId: null }] },
				'2026-03',
			).nextAvailableDate,
		).toBe('2026-04-13');
	});
	it('substitutes an available occurrence, prevents repeated days and reports only actual conflicts', () => {
		const first = { assigneeId: 'a', startsAt: '2026-03-30T06:00Z' };
		const planned = suggestSeriesSlots(
			{ ...input, overrides: [{ ...override, startsOn: '2026-04-06' }] },
			first,
			'weekly',
			3,
		);
		expect(planned.map((p) => p.slot.startsAt.slice(0, 10))).toEqual(['2026-03-30', '2026-04-13', '2026-04-20']);
		expect(planned[1].alternative).toBe(true);
		const appt = {
			id: 'one',
			assigneeId: 'a',
			startsAt: '2026-03-30T06:00Z',
			endsAt: '2026-03-30T06:30Z',
			patientName: 'Test',
		};
		expect(
			detectOverrideConflicts(override, [
				appt,
				{ ...appt, id: 'b', assigneeId: 'b' },
				{ ...appt, id: 'c', status: 'cancelled' },
			]).map((c) => c.appointmentId),
		).toEqual(['one']);
		expect(detectOverrideConflicts({ ...override, startMinute: 510, endMinute: 540 }, [appt])).toEqual([]);
	});
});
describe('canton-wide holidays', () => {
	it.each([
		['ZH', '2024-03-29'],
		['BE', '2024-01-02'],
		['BS', '2024-05-01'],
		['TI', '2024-05-30'],
		['GE', '2024-09-05'],
		['LU', '2024-05-30'],
	] as const)('%s includes %s', (canton, date) => {
		expect(swissPublicHolidays(canton, 2024).map((h) => h.date)).toContain(date);
	});
	it('distinguishes Ticino local rest days and Vaud Bettagsmontag', () => {
		expect(swissPublicHolidays('TI', 2026).map((h) => h.date)).toContain('2026-06-29');
		expect(swissPublicHolidays('VD', 2026).map((h) => h.date)).toContain('2026-09-21');
		expect(swissPublicHolidays('ZH', 2026).map((h) => h.date)).not.toContain('2026-06-04');
	});
});
it('folds UTF-8 by octet, escapes text and keeps stable UIDs on cancellation', () => {
	const event = {
		id: 'abc',
		startsAt: '2026-04-10T10:00Z',
		endsAt: '2026-04-10T10:30Z',
		title: 'ä'.repeat(100) + ';A,B\\C\nD',
		sequence: 3,
	};
	const ics = buildAppointmentIcs([event], 'CANCEL', event.startsAt);
	expect(ics.split('\r\n').every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
	const unfolded = ics.replace(/\r\n /g, '');
	expect(unfolded).toContain('\\;A\\,B\\\\C\\nD');
	expect(unfolded).toContain('SEQUENCE:3');
	expect(unfolded).toContain('UID:abc@clinks.ch');
	expect(unfolded).toContain('METHOD:CANCEL');
});
