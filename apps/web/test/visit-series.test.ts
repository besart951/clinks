import type { Appointment } from '@clinks/domain/appointments';
import type { VisitNeed } from '@clinks/domain/care';
import type { TourDay } from '@clinks/domain/tour-slots';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { VisitSeriesModel } from '../src/lib/features/spitex/visit-series.svelte.ts';

const zone = 'Europe/Zurich';
const dates = ['2032-01-06', '2032-01-08', '2032-01-13', '2032-01-15'];
const visit = (date: string, over: Partial<Appointment> = {}) =>
	({
		id: date,
		kind: 'spitex',
		status: 'planned',
		assigneeId: null,
		reserveState: null,
		billedInvoiceId: null,
		durationOnly: false,
		arrivalWindow: null,
		start: date + 'T08:00:00+01:00',
		end: date + 'T08:30:00+01:00',
		revision: 1,
		visitOrigin: { date, revision: 1, conflict: false },
		...over,
	}) as unknown as Appointment;
const need = { id: 'need', revision: 4, weekdays: [2, 4], intervalDays: null } as unknown as VisitNeed;

function series(rows = dates.map((date) => visit(date)), busy: string[] = [], unconfirmed: string[] = []) {
	const slots = vi.fn(async (date: string): Promise<TourDay> => ({
		date,
		timeZone: zone,
		people: [
			{
				userId: 'fatma',
				confirmed: !unconfirmed.includes(date),
				free: busy.includes(date)
					? []
					: [{ start: Date.parse(date + 'T07:00:00+01:00'), end: Date.parse(date + 'T12:00:00+01:00') }],
			},
		],
	}));
	const model = new VisitSeriesModel({ slots }, () => ({ visit: rows[0]!, need, rows }), zone);
	return { model, slots };
}

beforeEach(() => void vi.useFakeTimers({ now: new Date('2032-01-05T09:00:00Z') }));
afterEach(() => void vi.useRealTimers());

it('starts on the weekday of the visit, takes in others and says which days stay open', async () => {
	const { model, slots } = series(undefined, ['2032-01-08']);
	expect(model.weekdays).toEqual([2]);
	expect(model.selected.map((item) => item.date)).toEqual(['2032-01-06', '2032-01-13']);
	model.toggleWeekday(4);
	expect(model.stateOn('2032-01-08')).toBe('unchecked');
	model.userId = 'fatma';
	await vi.waitFor(() => expect(model.stateOn('2032-01-15')).toBe('ready'));
	expect(model.stateOn('2032-01-08')).toBe('blocked');
	expect(model.stateOn('2032-01-07')).toBeNull();
	expect(model.open).toBe(1);
	expect(model.assignable).toBe(3);
	// Every day is asked for once, also when a day is left out or another person is chosen.
	model.toggle('2032-01-13');
	await model.check();
	expect(slots.mock.calls.map(([date]) => date).sort()).toEqual(dates);
	expect(model.stateOn('2032-01-13')).toBe('skipped');
	const change = model.change();
	expect(change).toMatchObject({ revision: 4, action: { kind: 'assign', unit: 'weeks', interval: 1, days: [2, 4] } });
	expect(change.visits.map(({ id, include }) => [id, include])).toEqual([
		['2032-01-06', true],
		['2032-01-08', true],
		['2032-01-13', false],
		['2032-01-15', true],
	]);
});

it('leaves out visits someone already has until they are taken in on purpose', () => {
	const { model } = series([visit(dates[0]!), visit(dates[2]!, { assigneeId: 'daniel' as Appointment['assigneeId'] })]);
	expect(model.selected).toHaveLength(1);
	expect(model.stateOn(dates[2]!)).toBe('skipped');
	model.toggle(dates[2]!);
	expect(model.selected).toHaveLength(2);
});

it('asks again after a failed check and refuses an impossible rhythm', async () => {
	const { model, slots } = series();
	await model.check();
	slots.mockClear();
	slots.mockRejectedValueOnce(new Error('offline'));
	model.toggleWeekday(4);
	model.userId = 'fatma';
	await vi.waitFor(() => expect(model.stateOn('2032-01-15')).toBe('ready'));
	expect(model.stateOn('2032-01-08')).toBe('unchecked');
	await model.check();
	expect(model.stateOn('2032-01-08')).toBe('ready');
	model.setRhythm({ interval: Number.NaN });
	expect(model.valid).toBe(false);
	expect(model.items).toEqual([]);
});

it('does not promise a day in a week without confirmed hours, which saving leaves open', async () => {
	const { model } = series(undefined, [], ['2032-01-13']);
	model.userId = 'fatma';
	await vi.waitFor(() => expect(model.stateOn('2032-01-06')).toBe('ready'));
	expect(model.stateOn('2032-01-13')).toBe('unclear');
	expect([model.open, model.assignable]).toEqual([1, 1]);
});
