import { describe, expect, it } from 'vitest';
import { calendarDatesIn } from '../src/spitex/spitex-release.ts';
import { effectiveStatus } from '../src/finance/money.ts';
import { revenueByClient } from '../src/insights/client-revenue.ts';
import { appointmentCharge } from '../src/insights/billing-rates.ts';
import type { UserId } from '../src/shared/ids.ts';
import {
	change,
	compareDelays,
	daysOverdue,
	monthlyRevenue,
	outstandingBalance,
	overdue,
	periodRange,
	receivablesByAge,
	revenue,
	revenueSeries,
	shiftPeriod,
	unbilledAppointments,
	estimatedAmount,
	unbilled,
	utilization,
} from '../src/insights/insights.ts';
import type { Appointment } from '../src/calendar/appointments.ts';
import type { Invoice } from '../src/finance/invoices.ts';

const line = (francs: number) => ({ description: 'x', quantity: 1, unitPrice: francs * 100, vatRate: 0 as const });
const invoice = (overrides: Partial<Invoice>): Invoice => ({
	id: crypto.randomUUID() as Invoice['id'],
	tenantId: 't' as Invoice['tenantId'],
	revision: 1,
	createdAt: '',
	updatedAt: '',
	number: '',
	kind: 'invoice',
	partyId: 'c' as Invoice['partyId'],
	issueDate: '2026-11-10',
	dueDate: '2026-12-10',
	status: 'open',
	lines: [line(100)],
	payments: [],
	reminderLevel: 0,
	reminders: [],
	notes: '',
	appointmentIds: [],
	serviceFrom: null,
	serviceTo: null,
	documentId: null,
	pdfSha256: null,
	...overrides,
});
const appointment = (overrides: Partial<Appointment>): Appointment => ({
	id: crypto.randomUUID() as Appointment['id'],
	tenantId: 't' as Appointment['tenantId'],
	revision: 1,
	createdAt: '',
	updatedAt: '',
	title: 'Behandlung',
	kind: 'physio',
	status: 'done',
	partyId: 'p' as Appointment['partyId'],
	assigneeId: 'u1' as UserId,
	start: '2026-11-10T08:00:00.000Z',
	end: '2026-11-10T08:45:00.000Z',
	location: '',
	notes: '',
	seriesId: null,
	service: 'general',
	arrivalWindow: null,
	billedInvoiceId: null,
	...overrides,
});

describe('client revenue', () => {
	const month = periodRange('month', '2026-11-23');
	const a = 'a' as Invoice['partyId'],
		b = 'b' as Invoice['partyId'];
	const clients = new Set([a, b]);

	it('keeps issued totals in rappen, independently of payments, names or the displayed period', () => {
		const rows = [
			invoice({
				partyId: a,
				lines: [line(200)],
				status: 'partially_paid',
				payments: [{ date: '2026-11-13', amount: 1275 }],
			}),
			invoice({ partyId: a, kind: 'credit_note', lines: [line(50)] }),
			invoice({ partyId: b, issueDate: '2026-11-01', lines: [{ ...line(0), unitPrice: 15003 }], status: 'paid' }),
			invoice({ partyId: a, status: 'draft' }),
			invoice({ partyId: b, status: 'cancelled' }),
			invoice({ partyId: b, issueDate: '2026-10-31' }),
			invoice({ partyId: a, issueDate: '2026-12-01' }),
			invoice({ partyId: 'supplier' as Invoice['partyId'] }),
		];
		const groups = revenueByClient(rows, month, { clients, appointments: [] });
		expect(groups.map((g) => [g.partyId, g.documents.length, g.amount])).toEqual([
			[b, 1, 15005],
			[a, 2, 15000],
			[null, 1, 10000],
		]);
		expect(groups[1].documents.map((d) => d.amount)).toEqual(expect.arrayContaining([20000, -5000]));
		expect(groups.reduce((n, g) => n + g.amount, 0)).toBe(revenue(rows, month));
		expect(revenueByClient(rows, month, { clients: new Set(), appointments: [] })).toMatchObject([
			{ partyId: null, amount: 40005 },
		]);
	});

	it('attributes a different payer only when all linked visits agree, including reverse links', () => {
		const v = appointment({ partyId: a, kind: 'spitex' }),
			w = appointment({ partyId: b }),
			unlinked = appointment({ partyId: a });
		const payer = invoice({ appointmentIds: [v.id, unlinked.id] });
		const reverse = invoice({});
		const ambiguous = invoice({ partyId: b, appointmentIds: [v.id, w.id] });
		const unseen = invoice({ partyId: b, appointmentIds: [v.id, appointment({}).id] });
		const crossed = invoice({ partyId: a, tenantId: 'another' as Invoice['tenantId'], appointmentIds: [w.id] });
		const conflict = invoice({ partyId: a, appointmentIds: [w.id] });
		const unrelated = appointment({ partyId: b, kind: 'meeting' });
		const rows = [
			payer,
			reverse,
			ambiguous,
			unseen,
			crossed,
			conflict,
			invoice({ partyId: a, appointmentIds: [unrelated.id] }),
		];
		const appointments = [v, unlinked, unrelated, { ...w, billedInvoiceId: reverse.id }];
		const groups = revenueByClient(rows, month, { clients, appointments });
		expect(groups.find((g) => g.partyId === a)?.documents).toMatchObject([{ id: payer.id }]);
		expect(groups.find((g) => g.partyId === b)?.documents).toMatchObject([{ id: reverse.id }]);
		expect(groups.find((g) => g.partyId === null)?.documents).toHaveLength(5);
		expect(groups.reduce((n, g) => n + g.amount, 0)).toBe(revenue(rows, month));
		expect(revenueByClient([payer], month, { clients: new Set([b]), appointments })[0].partyId).toBeNull();
		expect(groups.flatMap((g) => g.documents).every((d) => !('lines' in d || 'notes' in d))).toBe(true);
	});

	it('keeps a negative credit balance and stable ordering across sync snapshots', () => {
		const rows = [invoice({ partyId: a }), invoice({ partyId: b }), invoice({ kind: 'credit_note' })];
		const groups = revenueByClient(rows, month, { clients, appointments: [] });
		expect(groups.at(-1)).toMatchObject({ partyId: null, amount: -10000 });
		expect(groups).toEqual(revenueByClient([...rows].reverse(), month, { clients, appointments: [] }));
		expect(revenueByClient([], month, { clients, appointments: [] })).toEqual([]);
	});
});

describe('insights', () => {
	it('compares January with December and the prior January after credit notes', () => {
		const rows = [
			invoice({ issueDate: '2026-01-03', lines: [line(1300)] }),
			invoice({ issueDate: '2026-01-04', kind: 'credit_note' }),
			invoice({ issueDate: '2025-12-31', lines: [line(1000)] }),
			invoice({ issueDate: '2025-01-01', lines: [line(1500)] }),
			invoice({ issueDate: '2025-01-14', status: 'cancelled' }),
			invoice({ issueDate: '2025-12-31', status: 'draft' }),
		];
		expect(monthlyRevenue(rows, '2026-01-19', '2026-02-01')).toMatchObject({
			current: 120000,
			provisional: false,
			previous: { range: { from: '2025-12-01' }, amount: 100000, difference: 20000, ratio: 0.2 },
			priorYear: { range: { from: '2025-01-01' }, amount: 150000, difference: -30000, ratio: -0.2 },
		});
	});

	it('stops all three periods at the same day and caps short or leap months', () => {
		const rows = ['2024-02-29', '2024-03-30', '2024-03-31', '2023-03-31'].map((issueDate) => invoice({ issueDate }));
		const march = monthlyRevenue(rows, '2024-03-01', '2024-03-30');
		expect(march).toMatchObject({
			provisional: true,
			current: 10000,
			previous: { amount: 10000, range: { to: '2024-03-01' } },
			priorYear: { amount: 0, range: { to: '2023-03-31' } },
		});
		expect(revenueSeries(rows, march.range, 2).map((point) => point.amount)).toEqual([10000, 10000]);
		const leap = monthlyRevenue(rows, '2024-02-29', '2024-02-29');
		expect(leap.previous.range.to).toBe('2024-01-30');
		expect(leap.priorYear.range.to).toBe('2023-03-01');
		expect(monthlyRevenue(rows, '2024-02-29', '2024-03-01').previous.range.to).toBe('2024-02-01');
	});

	it('keeps CHF differences when a percentage would be misleading', () => {
		const credit = invoice({ kind: 'credit_note', issueDate: '2026-10-03' });
		const rows = [credit, invoice({})];
		const november = monthlyRevenue(rows, '2026-11-10', '2027-02-01');
		expect(november.previous).toMatchObject({ difference: 20000, ratio: null });
		expect(november.priorYear).toMatchObject({ difference: 10000, ratio: null });
		expect(
			monthlyRevenue([credit, invoice({ issueDate: '2026-09-02' })], '2026-10-01', '2027-02-01').previous,
		).toMatchObject({ difference: -20000, ratio: null });
		expect(monthlyRevenue(rows, '2026-12-01', '2027-02-01').previous.ratio).toBe(-1);
	});

	it('builds and shifts periods', () => {
		expect(periodRange('week', '2026-12-03')).toMatchObject({ from: '2026-11-30', to: '2026-12-07' });
		expect(periodRange('quarter', '2026-11-15')).toMatchObject({ from: '2026-10-01', to: '2027-01-01' });
		expect(shiftPeriod(periodRange('month', '2026-01-20'), -1)).toMatchObject({ from: '2025-12-01' });
		expect(shiftPeriod(periodRange('year', '2026-05-01'), 1).from).toBe('2027-01-01');
	});

	it('counts issued invoices by issue date and subtracts credit notes', () => {
		const november = periodRange('month', '2026-11-01');
		const rows = [
			invoice({}),
			invoice({ status: 'draft' }),
			invoice({ status: 'cancelled' }),
			invoice({ kind: 'credit_note', lines: [line(30)] }),
			invoice({ issueDate: '2026-10-31' }),
		];
		expect(revenue(rows, november)).toBe(7000);
		const series = revenueSeries(rows, november, 3);
		expect(series.map((p) => p.range.from)).toEqual(['2026-09-01', '2026-10-01', '2026-11-01']);
		expect(series.map((p) => p.amount)).toEqual([0, 10000, 7000]);
	});

	it('sorts what is owed by age and lists the overdue, longest first', () => {
		const today = '2026-12-04';
		const rows = [
			invoice({ dueDate: '2026-12-20' }),
			invoice({ dueDate: '2026-11-20' }),
			invoice({ dueDate: '2026-10-20' }),
			invoice({ dueDate: '2026-09-01', reminderLevel: 2 }),
			invoice({ dueDate: '2026-09-01', payments: [{ date: '2026-09-02', amount: 10000 }] }),
		];
		expect(receivablesByAge(rows, today).map((b) => [b.bucket, b.count])).toEqual([
			['up_to_30', 2],
			['up_to_60', 1],
			['over_60', 1],
		]);
		expect(overdue(rows, today).map((o) => o.days)).toEqual([94, 45, 14]);
	});

	it('finds care appointments not billed yet and estimates them', () => {
		const now = new Date('2026-12-04T00:00:00.000Z');
		const rows = [
			appointment({}),
			appointment({
				start: '2026-11-03T08:00:00.000Z',
				end: '2026-11-03T09:00:00.000Z',
				kind: 'spitex',
				service: null,
			}),
			appointment({ billedInvoiceId: 'i' as Appointment['billedInvoiceId'] }),
			appointment({ status: 'cancelled' }),
			appointment({ kind: 'meeting' }),
			appointment({ kind: 'spitex', status: 'planned' }),
			appointment({ status: 'confirmed' }),
			appointment({ start: '2026-12-05T08:00:00.000Z', end: '2026-12-05T09:00:00.000Z' }),
		];
		expect(unbilled(rows, now)).toEqual({
			count: 2,
			estimate: appointmentCharge(rows[0]).unitPrice + appointmentCharge(rows[1]).unitPrice,
			oldest: '2026-11-03',
		});
	});

	it('uses the tenant day and the same cut-off for the total, estimate and individual appointments', () => {
		const dateOf = calendarDatesIn('Europe/Zurich');
		const visit = appointment({ start: '2026-10-31T23:15:00.000Z', end: '2026-11-01T00:15:00.000Z' });
		const now = new Date(visit.end);
		const rows = [
			visit,
			appointment({ ...visit, partyId: null }),
			appointment({ ...visit, end: '2026-11-01T00:15:01.000Z' }),
			appointment({ ...visit, billedInvoiceId: 'i' as Invoice['id'] }),
		];
		expect(unbilledAppointments(rows, now)).toEqual([visit]);
		expect(unbilled(rows, now, dateOf)).toEqual({ count: 1, oldest: '2026-11-01', estimate: estimatedAmount(visit) });
		const worked = new Map([[visit.assigneeId!, 120]]);
		expect(utilization([visit], worked, periodRange('month', '2026-11-02'), now, dateOf)[0].ratio).toBe(0.5);
		expect(utilization([visit], worked, periodRange('month', '2026-10-31'), now, dateOf)[0].care).toBe(0);
	});
	it('puts care time against worked time per person', () => {
		const u1 = 'u1' as UserId,
			u2 = 'u2' as UserId;
		const rows = utilization(
			[
				appointment({}),
				appointment({ assigneeId: u2, start: '2026-11-11T08:00:00.000Z', end: '2026-11-11T10:00:00.000Z' }),
			],
			new Map([
				[u1, 90],
				[u2, 0],
			]),
			periodRange('month', '2026-11-01'),
			new Date('2026-12-01T00:00:00.000Z'),
		);
		expect(rows).toEqual([
			{ userId: u1, care: 45, worked: 90, ratio: 0.5 },
			{ userId: u2, care: 120, worked: 0, ratio: null },
		]);
		expect(change(110, 100)).toBeCloseTo(0.1);
		expect(change(5, 0)).toBeNull();
	});
});

describe('receivable age in the list and management report', () => {
	const today = '2026-12-01';
	const partial = invoice({ number: '1', dueDate: '2026-11-01', payments: [{ amount: 2500, date: '2026-11-20' }] });
	const called = invoice({ number: '2', dueDate: '2026-11-26', reminderLevel: 1 });
	const settled = invoice({ ...partial, payments: [...partial.payments, { amount: 7500, date: today }] });
	const current = invoice({ number: '3', dueDate: today, reminderLevel: 1 });
	it('counts only positive, previously due receivables, including the remaining part of a debt', () => {
		const earlier = { dueDate: '2026-11-01' };
		const other = [
			current,
			settled,
			invoice({ ...earlier, status: 'draft' }),
			invoice({ ...earlier, status: 'cancelled' }),
			invoice({ ...earlier, kind: 'credit_note' }),
			invoice({}),
		];
		expect(effectiveStatus(invoice({ ...earlier, kind: 'credit_note' }), today)).toBe('open');
		expect(other.map((row) => daysOverdue(row, today))).toEqual([0, 0, 0, 0, 0, 0]);
		expect(overdue([...other, called, partial], today).map(({ days, balance }) => [days, balance])).toEqual([
			[30, 7500],
			[5, 10000],
		]);
		expect(outstandingBalance(current)).toBe(10000);
		expect(outstandingBalance(settled)).toBe(0);
		expect(daysOverdue(current, '2026-12-02')).toBe(1);
		expect(daysOverdue(invoice({ dueDate: '2026-10-24' }), '2026-10-26')).toBe(2);
	});
	it('sorts by age, number and ID in a stable order and leaves current documents last', () => {
		const ties = [invoice({ ...called, id: 'z' as Invoice['id'] }), invoice({ ...called, id: 'a' as Invoice['id'] })];
		const row = (invoice: Invoice) => ({ invoice, days: daysOverdue(invoice, today) });
		const input = [current, ties[0], partial, ties[1]].map(row);
		for (const descending of [true, false]) {
			const ids = [...input].sort((a, b) => compareDelays(a, b, descending)).map((r) => r.invoice.id);
			expect(ids).toEqual(descending ? [partial.id, 'a', 'z', current.id] : ['a', 'z', partial.id, current.id]);
		}
	});
});
