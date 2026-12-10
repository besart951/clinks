import { describe, expect, it } from 'vitest';
import { appointmentCharge } from '../src/billing-rates.ts';
import type { UserId } from '../src/ids.ts';
import {
	change,
	overdue,
	periodRange,
	receivablesByAge,
	revenue,
	revenueSeries,
	shiftPeriod,
	unbilled,
	utilization,
} from '../src/insights.ts';
import type { Appointment } from '../src/appointments.ts';
import type { Invoice } from '../src/invoices.ts';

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

describe('insights', () => {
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
			appointment({ start: '2026-12-05T08:00:00.000Z', end: '2026-12-05T09:00:00.000Z' }),
		];
		expect(unbilled(rows, now)).toEqual({
			count: 2,
			estimate: appointmentCharge(rows[0]).unitPrice + appointmentCharge(rows[1]).unitPrice,
			oldest: '2026-11-03',
		});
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
