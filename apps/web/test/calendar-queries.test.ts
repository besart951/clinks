import { expect, it, vi } from 'vitest';
import { toCalendarDate } from '@clinks/domain/dates';
import type { Appointment } from '@clinks/domain/appointments';
import { appointmentDays, calendarRows, linkedAppointment } from '../src/lib/features/calendar/calendar-queries.ts';
import { appointmentDraft } from '../src/lib/features/calendar/appointment-fields.ts';
import { CalendarBookingHours } from '../src/lib/features/booking/calendar-availability.svelte.ts';
import { reportSource } from './support/report.ts';

function calendar() {
	const { source, env, user } = reportSource();
	const row = env.db.table('appointments').find((a) => a.tenantId === source.session.tenantId)!;
	return { source: { ...source, api: env.api }, row, env, user };
}

it('blocks calendar reads including cached links for a planner without calendar access', async () => {
	const { source, row } = calendar();
	const get = vi.spyOn(source.api.appointments, 'get');
	const list = vi.spyOn(source.api.appointments, 'list');
	source.session.can = (key) => key === 'planner.read';
	const signal = new AbortController().signal;
	expect(await linkedAppointment(source, row.id, row, signal)).toBeNull();
	expect(await linkedAppointment(source, row.id, null, signal)).toBeNull();
	const date = toCalendarDate(row.start);
	expect((await calendarRows(source, [date, date], (row) => row)).appointments).toEqual([]);
	expect(get).not.toHaveBeenCalled();
	expect(list).not.toHaveBeenCalled();
});

it.each(['leave', 'revoke', 'switch', 'stay'] as const)('checks a late appointment link on %s', async (change) => {
	const { source, row, env } = calendar();
	const pending = Promise.withResolvers<Appointment>();
	vi.spyOn(source.api.appointments, 'get').mockReturnValue(pending.promise);
	const controller = new AbortController();
	const opened = linkedAppointment(source, row.id, null, controller.signal);
	if (change === 'leave') controller.abort();
	if (change === 'revoke') source.session.can = () => false;
	if (change === 'switch') env.as('besi@stille.ch', 'Stille Physio');
	pending.resolve(row);
	expect(await opened).toEqual(change === 'stay' ? row : null);
});

it('groups a local day across a UTC date boundary and distinguishes open from assigned', () => {
	const { row, user } = calendar();
	const start = new Date(2026, 9, 25, 0, 15).toISOString();
	const assigned = { ...row, assigneeId: user.id, start };
	const open = { ...row, assigneeId: null, start: new Date(2026, 9, 25, 21, 30).toISOString() };
	const on = appointmentDays([assigned, open]);
	expect(on('2026-10-25')).toEqual([assigned, open]);
	expect(on('2026-10-25', null)).toEqual([open]);
	expect(on('2026-10-25', user.id)).toEqual([assigned]);
	expect(on('2026-10-24')).toEqual([]);
});

it('keeps the proposed time range positive even in the last five-minute grid slot', () => {
	expect(appointmentDraft('2026-12-28', 9 * 60, null, null)).toMatchObject({ startTime: '09:00', endTime: '09:30' });
	expect(appointmentDraft('2026-12-28', 23 * 60 + 35, null, null)).toMatchObject({
		startTime: '23:35',
		endTime: '23:55',
	});
	const last = appointmentDraft('2026-12-28', 23 * 60 + 55, null, null);
	expect(last.endTime > last.startTime).toBe(true);
	expect(last.endTime).toBe('23:55');
});

const rule = { weekday: 1, startMinute: 480, endMinute: 720, validFrom: null, validUntil: null, bookableOnline: true };
function availability() {
	const { source, env } = calendar();
	env.as('besi@stille.ch', 'Stille Physio');
	source.session.can = (key) => key === 'calendar.write';
	const booking = {
		overrides: vi.fn(async () => []),
		therapists: vi.fn(async () => []),
		inbox: vi.fn(async () => []),
		rules: vi.fn(async () => [rule]),
	};
	return { hours: new CalendarBookingHours({ ...source, booking }), booking, source, env };
}
it('discards outdated booking hours and hides bands on permission loss', async () => {
	const { hours, booking, source } = availability();
	const pending = Promise.withResolvers<(typeof rule)[]>();
	booking.rules.mockReturnValueOnce(pending.promise);
	const old = hours.load();
	await vi.waitFor(() => expect(booking.rules).toHaveBeenCalledWith('me'));
	await hours.load();
	pending.resolve([{ ...rule, startMinute: 360 }]);
	await old;
	expect(hours.bands('2026-11-23')).toMatchObject([{ from: 480, to: 720 }]);
	expect(booking.therapists).not.toHaveBeenCalled();
	source.session.can = () => false;
	expect(hours.bands('2026-11-23')).toEqual([]);
});
it('stops dependent booking requests on a tenant switch', async () => {
	const { hours, booking, env } = availability();
	booking.overrides.mockImplementationOnce(async () => {
		env.as('besi@stille.ch', 'Stille Spitex Seeland');
		return [];
	});
	await hours.load();
	expect(booking.rules).not.toHaveBeenCalled();
	expect(hours.bands('2026-11-23')).toEqual([]);
});
