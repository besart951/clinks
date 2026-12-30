import { describe, expect, it } from 'vitest';
import {
	computeDaySlots,
	computeMonthAvailability,
	detectOverrideConflicts,
	suggestSeriesSlots,
} from '../src/booking/availability.ts';
import type { AvailabilityInput, AvailabilityOverride } from '../src/booking/booking.ts';
import { bookingRecipients } from '../src/booking/booking.ts';
import {
	allowsSeries,
	canResendCode,
	canSelfManage,
	conflictsWithAbsence,
	cutoffAt,
	requestedSlots,
	reservationBounds,
	reviewBookingChange,
} from '../src/booking/reservations.ts';
import { buildAppointmentIcs } from '../src/calendar/ics.ts';
import { swissPublicHolidays } from '../src/shared/swiss-holidays.ts';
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

describe('reservations and self-service changes', () => {
	const first = { assigneeId: 'a', startsAt: '2026-03-30T06:00:00Z' };
	const second = { assigneeId: 'a', startsAt: '2026-03-30T06:30:00Z' };
	it('sorts the submitted times, prevents simultaneous visits with different staff, and respects buffers for the same therapist', () => {
		const selected = [second, first];
		expect(requestedSlots(input, selected)?.map((v) => v.startsAt)).toEqual([
			'2026-03-30T06:00:00.000Z',
			'2026-03-30T06:30:00.000Z',
		]);
		expect(selected[0]).toBe(second);
		expect(requestedSlots(input, [first, { ...first, assigneeId: 'b' }])).toBeNull();
		const buffered = {
			...input,
			type: { ...type, bufferAfterMinutes: 15 },
			rules: input.rules.map((r) => ({ ...r, endMinute: 600 })),
		};
		expect(requestedSlots(buffered, selected)).toBeNull();
		expect(requestedSlots(buffered, [first, { ...second, assigneeId: 'b' }])).toHaveLength(2);
		expect(allowsSeries({ ...type, allowSeries: false }, 2)).toBe(false);
		expect(allowsSeries(type, type.maxSeriesCount + 1)).toBe(false);
		expect(allowsSeries(type, type.maxSeriesCount)).toBe(true);
	});
	it('rechecks approved absences in the exact half-open reservation including buffers', () => {
		const slot = { ...first, endsAt: second.startsAt };
		const bounds = {
			assigneeId: first.assigneeId,
			...reservationBounds(slot, { bufferBeforeMinutes: 10, bufferAfterMinutes: 10 }),
		};
		const away = { ...first, startsAt: second.startsAt, endsAt: '2026-03-30T08:00:00Z' };
		expect(conflictsWithAbsence([bounds], [away])).toBe(true);
		expect(conflictsWithAbsence([bounds], [{ ...away, assigneeId: 'b' }])).toBe(false);
		expect(conflictsWithAbsence([bounds], [{ ...away, startsAt: '2026-03-30T06:40:00Z' }])).toBe(false);
		expect(
			conflictsWithAbsence([bounds], [{ ...away, startsAt: '2026-03-30T05:30:00Z', endsAt: '2026-03-30T05:51:00Z' }]),
		).toBe(true);
	});
	it('includes the cutoff instant and excludes the appointment start and cancelled bookings', () => {
		const visit = { status: 'planned', startsAt: first.startsAt, cutoffAt: cutoffAt(first.startsAt, 1) };
		const limit = Date.parse(visit.cutoffAt);
		expect(canSelfManage(visit, limit)).toBe(true);
		expect(canSelfManage(visit, limit + 1)).toBe(false);
		expect(canSelfManage({ ...visit, status: 'cancelled' }, limit)).toBe(false);
		expect(canSelfManage({ ...visit, cutoffAt: first.startsAt }, Date.parse(first.startsAt))).toBe(false);
		expect(canResendCode(1, 0, 59_999)).toBe(false);
		expect(canResendCode(1, 0, 60_000)).toBe(true);
		expect(canResendCode(2, 0, 60_000)).toBe(false);
	});
});

describe('online booking changes', () => {
	const now = Date.parse('2026-03-01T00:00:00Z');
	const first = { appointmentId: 'one', assigneeId: null, status: 'confirmed', startsAt: '2026-03-02T00:00:00Z' };
	const next = { ...first, appointmentId: 'two', startsAt: '2026-03-09T00:00:00Z' };
	it('refuses the whole series at a cutoff and excludes past or cancelled visits', () => {
		const visits = [next, first, { ...next, appointmentId: 'three', status: 'cancelled' }];
		expect(reviewBookingChange(visits, { kind: 'cancel' }, 24, now + 1)).toEqual({ error: 'cutoff' });
		expect(reviewBookingChange(visits, { kind: 'cancel' }, 24, now)).toEqual({
			appointmentIds: new Set(['one', 'two']),
		});
		expect(reviewBookingChange(visits, { kind: 'cancel' }, 24, Date.parse(first.startsAt))).toEqual({
			appointmentIds: new Set(['two']),
		});
	});
	it('never widens an unknown appointment to the remaining series', () => {
		expect(reviewBookingChange([first], { kind: 'cancel', appointmentId: 'two' }, 0, now)).toEqual({
			error: 'missing',
		});
	});
	it('compares instants and staff before retrying a reschedule', () => {
		const visits = [{ ...first, assigneeId: 'a' }];
		const move = (assigneeId: string) =>
			reviewBookingChange(
				visits,
				{ kind: 'reschedule', appointmentId: 'one', slot: { assigneeId, startsAt: '2026-03-02T01:00:00+01:00' } },
				24,
				now,
			);
		expect(move('a')).toEqual({ appointmentIds: new Set() });
		expect(move('b')).toEqual({ appointmentIds: new Set(['one']) });
	});
});

it('addresses a booking notice to each normalized mailbox once in first-seen order', () => {
	expect(bookingRecipients(['C@example.ch', 'a@EXAMPLE.CH', 'c@example.ch'])).toEqual(['c@example.ch', 'a@example.ch']);
});
