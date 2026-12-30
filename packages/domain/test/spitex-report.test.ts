import { describe, expect, it } from 'vitest';
import {
	formatHours,
	hoursByPerson,
	hoursColumns,
	rangeWeeks,
	reportRange,
	reportVisits,
	visitTotals,
} from '../src/spitex/spitex-report.ts';
import type { Appointment } from '../src/calendar/appointments.ts';

const visit = (id: string, assigneeId: string | null, start: string, end: string, status = 'planned') =>
	({ id, kind: 'spitex', status, assigneeId, start, end }) as unknown as Appointment;

describe('Spitex printouts', () => {
	it('spans a day, a week from Monday and a whole month', () => {
		expect(reportRange('day', '2026-11-25').days).toEqual(['2026-11-25']);
		const week = reportRange('week', '2026-11-25');
		expect([week.from, week.to, week.days.length]).toEqual(['2026-11-23', '2026-11-29', 7]);
		const month = reportRange('month', '2026-02-10');
		expect([month.from, month.to, month.days.length]).toEqual(['2026-02-01', '2026-02-28', 28]);
	});

	it('keeps the chosen people, drops cancelled visits and open ones unless everyone is printed', () => {
		const visits = [
			visit('b', 'ruth', '2026-11-25T10:00:00', '2026-11-25T10:30:00'),
			visit('a', 'fatma', '2026-11-25T08:00:00', '2026-11-25T09:00:00'),
			visit('c', 'fatma', '2026-11-25T11:00:00', '2026-11-25T11:30:00', 'cancelled'),
			visit('d', null, '2026-11-25T12:00:00', '2026-11-25T12:30:00'),
			visit('e', 'fatma', '2026-12-01T08:00:00', '2026-12-01T09:00:00'),
		];
		const week = reportRange('week', '2026-11-25');
		expect(reportVisits(visits, week, new Set(['fatma'])).map((entry) => entry.id)).toEqual(['a']);
		expect(reportVisits(visits, week, null).map((entry) => entry.id)).toEqual(['a', 'b', 'd']);
	});

	it('counts one current state per ID before applying scope and date, including cancellations', () => {
		const original = { ...visit('a', 'fatma', '2026-11-25T08:00:00', '2026-11-25T09:30:00'), revision: 1 };
		const cancelled = { ...original, status: 'cancelled' as const, revision: 2 };
		const moved = { ...original, start: '2026-11-26T08:00:00', end: '2026-11-26T09:00:00', revision: 3 };
		const day = reportRange('day', '2026-11-25');
		expect(reportVisits([cancelled, original], day, null)).toEqual([]);
		expect(reportVisits([original, cancelled, moved], day, null)).toEqual([]);
		expect(reportVisits([moved, cancelled], reportRange('week', day.from), null)).toEqual([moved]);
		const other = visit('b', 'ruth', original.start, original.end);
		const open = visit('c', null, original.start, original.end);
		const rows = reportVisits([original, original, other, open, open], day, null);
		expect(rows).toHaveLength(3);
		const totals = visitTotals(rows, [original.assigneeId!, other.assigneeId!]);
		expect([...totals]).toEqual([
			['fatma', { count: 1, minutes: 90 }],
			['ruth', { count: 1, minutes: 90 }],
			[null, { count: 1, minutes: 90 }],
		]);
		expect([...visitTotals([original], [other.assigneeId!])][0]).toEqual(['ruth', { count: 0, minutes: 0 }]);
	});

	it('sums the hours per day, and per calendar week for a month', () => {
		const visits = [
			visit('a', 'fatma', '2026-11-23T08:00:00', '2026-11-23T09:30:00'),
			visit('b', 'fatma', '2026-11-30T08:00:00', '2026-11-30T08:45:00'),
			visit('c', 'ruth', '2026-11-23T08:00:00', '2026-11-23T08:30:00'),
		];
		const month = reportRange('month', '2026-11-10');
		const columns = hoursColumns('month', month);
		expect(columns.map((column) => column.week)).toEqual([44, 45, 46, 47, 48, 49]);
		const [fatma] = hoursByPerson(visits, ['fatma'], columns);
		expect([fatma.minutes.at(-2), fatma.minutes.at(-1), fatma.total]).toEqual([90, 45, 135]);
		expect(formatHours(fatma.total)).toBe('2:15');
		expect(rangeWeeks(month)).toHaveLength(6);
	});
});
