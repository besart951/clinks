import { appointmentCharge } from './billing-rates.ts';
import { addDays, addMonths, daysBetween, startOfMonth, startOfWeek, toCalendarDate } from '../shared/dates.ts';
import type { UserId } from '../shared/ids.ts';
import { invoiceTotals } from '../finance/money.ts';
import type { Appointment } from '../calendar/appointments.ts';
import type { Invoice } from '../finance/invoices.ts';
import type { CalendarDate, Rappen } from '../shared/records.ts';
import { unreachable } from '../shared/unreachable.ts';

/** Auswertungen: pure figures for the management overview, from invoices, appointments and working time. */

export const insightPeriods = ['week', 'month', 'quarter', 'year'] as const;
export type InsightPeriod = (typeof insightPeriods)[number];

/** A period from its first day up to, not including, `to`. */
export type PeriodRange = { kind: InsightPeriod; from: CalendarDate; to: CalendarDate };

export function periodRange(kind: InsightPeriod, anchor: CalendarDate): PeriodRange {
	switch (kind) {
		case 'week': {
			const from = startOfWeek(anchor);
			return { kind, from, to: addDays(from, 7) };
		}
		case 'month': {
			const from = startOfMonth(anchor);
			return { kind, from, to: addMonths(from, 1) };
		}
		case 'quarter': {
			const month = Math.floor((Number(anchor.slice(5, 7)) - 1) / 3) * 3 + 1;
			const from = `${anchor.slice(0, 4)}-${String(month).padStart(2, '0')}-01` as CalendarDate;
			return { kind, from, to: addMonths(from, 3) };
		}
		case 'year': {
			const from = `${anchor.slice(0, 4)}-01-01` as CalendarDate;
			return { kind, from, to: addMonths(from, 12) };
		}
		default:
			return unreachable(kind);
	}
}

/** The period `steps` before (negative) or after the given one. */
export function shiftPeriod(range: PeriodRange, steps: number): PeriodRange {
	const anchor =
		range.kind === 'week' ? addDays(range.from, 7 * steps) : addMonths(range.from, monthsOf(range.kind) * steps);
	return periodRange(range.kind, anchor);
}

const monthsOf = (kind: Exclude<InsightPeriod, 'week'>) => (kind === 'month' ? 1 : kind === 'quarter' ? 3 : 12);
const within = (date: CalendarDate, range: PeriodRange) => date >= range.from && date < range.to;
const issued = (invoice: Invoice) => invoice.status !== 'draft' && invoice.status !== 'cancelled';

/** Invoiced in a period: issued invoices by issue date, credit notes subtracted. */
export function* revenueItems(invoices: readonly Invoice[], range: PeriodRange) {
	for (const invoice of invoices) {
		if (!issued(invoice) || !within(invoice.issueDate, range)) continue;
		yield { invoice, amount: (invoice.kind === 'credit_note' ? -1 : 1) * invoiceTotals(invoice).gross };
	}
}

export function revenue(invoices: readonly Invoice[], range: PeriodRange): Rappen {
	let result = 0;
	for (const { amount } of revenueItems(invoices, range)) result += amount;
	return result;
}

/** Revenue of the period and the `count - 1` before it, oldest first. */
export function revenueSeries(
	invoices: readonly Invoice[],
	range: PeriodRange,
	count = 6,
): { range: PeriodRange; amount: Rappen }[] {
	return Array.from({ length: count }, (_, i) => {
		const period = i === count - 1 ? range : shiftPeriod(range, i - count + 1);
		return { range: period, amount: revenue(invoices, period) };
	});
}

// In the active month compare the same number of calendar days, capped at each month's end.
export function revenueRange(period: PeriodRange, today: CalendarDate): PeriodRange {
	return period.kind === 'month' && within(today, period) ? { ...period, to: addDays(today, 1) } : period;
}

export function monthlyRevenue(invoices: readonly Invoice[], anchor: CalendarDate, today: CalendarDate) {
	const month = periodRange('month', anchor);
	const range = revenueRange(month, today);
	const current = revenue(invoices, range);
	const provisional = within(today, month);

	function compare(steps: -1 | -12) {
		const full = shiftPeriod(month, steps);
		const limit = addDays(full.from, daysBetween(range.from, range.to));
		const reference = provisional && limit < full.to ? { ...full, to: limit } : full;
		const amount = revenue(invoices, reference);
		return {
			range: reference,
			amount,
			difference: current - amount,
			ratio: amount <= 0 || current < 0 ? null : change(current, amount),
		};
	}

	return { current, provisional, range, previous: compare(-1), priorYear: compare(-12) };
}

export const receivableBuckets = ['up_to_30', 'up_to_60', 'over_60'] as const;
export type ReceivableBucket = (typeof receivableBuckets)[number];

/** What is still owed, by days since it fell due (not yet due counts as up to 30). */
export function receivablesByAge(
	invoices: readonly Invoice[],
	today: CalendarDate,
): { bucket: ReceivableBucket; amount: Rappen; count: number }[] {
	const buckets = receivableBuckets.map((bucket) => ({ bucket, amount: 0, count: 0 }));
	for (const invoice of invoices) {
		const balance = outstandingBalance(invoice);
		if (!balance) continue;
		const late = daysBetween(invoice.dueDate, today);
		const bucket = buckets[late <= 30 ? 0 : late <= 60 ? 1 : 2];
		bucket.amount += balance;
		bucket.count += 1;
	}
	return buckets;
}

export function outstandingBalance(invoice: Invoice): Rappen {
	return issued(invoice) && invoice.kind !== 'credit_note' ? Math.max(0, invoiceTotals(invoice).balance) : 0;
}

/** A reminder alone does not make a debt late. On the due day it is still on time. */
export function daysOverdue(invoice: Invoice, day: CalendarDate): number {
	return invoice.dueDate < day && outstandingBalance(invoice) > 0 ? daysBetween(invoice.dueDate, day) : 0;
}

/** Keep non-overdue documents at the end in both directions and break ties independently of input order. */
export function compareDelays(
	a: Pick<OverdueInvoice, 'days' | 'invoice'>,
	b: Pick<OverdueInvoice, 'days' | 'invoice'>,
	longestFirst = true,
) {
	if (a.days === 0 && b.days > 0) return 1;
	if (b.days === 0 && a.days > 0) return -1;
	return (
		(longestFirst ? b.days - a.days : a.days - b.days) ||
		a.invoice.number.localeCompare(b.invoice.number) ||
		a.invoice.id.localeCompare(b.invoice.id)
	);
}

export type OverdueInvoice = { invoice: Invoice; days: number; balance: Rappen };

/** Invoices past their due date that are not paid, the longest overdue first. */
export function overdue(invoices: readonly Invoice[], today: CalendarDate): OverdueInvoice[] {
	return invoices
		.map((invoice) => ({ invoice, days: daysOverdue(invoice, today) }))
		.filter((row) => row.days > 0)
		.map((row) => ({ ...row, balance: invoiceTotals(row.invoice).balance }))
		.sort((a, b) => compareDelays(a, b));
}

export function occurredCare(appointment: Appointment, now: Date) {
	if (appointment.status !== 'done' || appointment.partyId === null) return false;
	// A visit may finish before its scheduled end. Use the same cut-off as the billing review.
	if (appointment.kind === 'spitex') return Date.parse(appointment.start) < now.getTime();
	return appointment.kind === 'physio' && Date.parse(appointment.end) <= now.getTime();
}

/** Both the total and the drill-down use this exact set, including the time cut-off. */
export function unbilledAppointments(appointments: readonly Appointment[], now: Date) {
	return appointments.filter((row) => row.billedInvoiceId === null && occurredCare(row, now));
}

export function estimatedAmount(row: Appointment): Rappen {
	const charge = appointmentCharge(row);
	return Math.round(charge.quantity * charge.unitPrice);
}

/** Care appointments that took place and are not on an invoice yet, with what billing them would bring. */
export function unbilled(
	appointments: readonly Appointment[],
	now: Date,
	dateOf: (instant: string) => CalendarDate = toCalendarDate,
): { count: number; estimate: Rappen; oldest: CalendarDate | null } {
	const rows = unbilledAppointments(appointments, now);
	const estimate = rows.reduce((sum, row) => sum + estimatedAmount(row), 0);
	const oldest = rows.reduce<string | null>((min, a) => (min === null || a.start < min ? a.start : min), null);
	return { count: rows.length, estimate, oldest: oldest ? dateOf(oldest) : null };
}

export type UtilizationRow = { userId: UserId; care: number; worked: number; ratio: number | null };

/**
 * Care time of each person (their appointments of the period that are over and not cancelled, in minutes) against
 * the time they worked. Without recorded work the ratio is unknown.
 */
export function utilization(
	appointments: readonly Appointment[],
	workedMinutes: ReadonlyMap<UserId, number>,
	range: PeriodRange,
	now: Date,
	dateOf: (instant: string) => CalendarDate = toCalendarDate,
): UtilizationRow[] {
	const care = new Map<UserId, number>();
	for (const a of appointments) {
		if (!a.assigneeId || a.status === 'cancelled' || (a.kind !== 'physio' && a.kind !== 'spitex')) continue;
		if (!within(dateOf(a.start), range) || Date.parse(a.end) > now.getTime()) continue;
		care.set(a.assigneeId, (care.get(a.assigneeId) ?? 0) + (Date.parse(a.end) - Date.parse(a.start)) / 60_000);
	}
	const people = new Set([...care.keys(), ...workedMinutes.keys()]);
	return [...people]
		.map((userId) => {
			const worked = workedMinutes.get(userId) ?? 0;
			const minutes = Math.round(care.get(userId) ?? 0);
			return { userId, care: minutes, worked, ratio: worked > 0 ? minutes / worked : null };
		})
		.sort((a, b) => (b.ratio ?? -1) - (a.ratio ?? -1));
}

/** Change from the previous value as a fraction (0.1 = +10 %); unknown when there was nothing before. */
export function change(current: number, previous: number): number | null {
	return previous === 0 ? null : (current - previous) / Math.abs(previous);
}
