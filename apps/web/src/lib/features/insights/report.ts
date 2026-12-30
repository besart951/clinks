import { revenueByClient } from '@clinks/domain/client-revenue';
import type { PartyId, UserId } from '@clinks/domain/ids';
import {
	change,
	estimatedAmount,
	monthlyRevenue,
	occurredCare,
	outstandingBalance,
	overdue,
	receivablesByAge,
	revenue,
	revenueItems,
	revenueRange,
	revenueSeries,
	shiftPeriod,
	unbilled,
	unbilledAppointments,
	utilization,
	type PeriodRange,
} from '@clinks/domain/insights';
import type { CalendarDate } from '@clinks/domain/records';
import { blockMinutes } from '@clinks/domain/work-time';
import { calendarDatesIn } from '@clinks/domain/zoned-day';
import { visitInvoices } from '../finance/unbilled-visits.ts';
import { reportNames } from '../report-names.ts';
import { needsAppointments, type InsightAccess } from './access.ts';
import type { InsightRows } from './queries.ts';

interface ReportInput {
	access: InsightAccess;
	range: PeriodRange;
	today: CalendarDate;
	instant: string;
	zone: string;
	data: InsightRows;
	unknown: string;
}

/** A single view of the current period for the overview, drill-downs and spreadsheet. */
export class InsightReport {
	readonly access: InsightAccess;
	readonly range: PeriodRange;
	readonly #today: CalendarDate;
	readonly #instant: string;
	readonly #data: InsightRows;
	readonly #unknown: string;
	readonly #dateOf: ReturnType<typeof calendarDatesIn>;

	constructor({ access, range, today, instant, zone, data, unknown }: ReportInput) {
		this.access = access;
		this.range = range;
		this.#today = today;
		this.#instant = instant;
		this.#dateOf = calendarDatesIn(zone);
		this.#data = data;
		this.#unknown = unknown;
	}

	get #directory() {
		return this.access.contacts ? this.#data?.directory : null;
	}

	get ready() {
		return !!this.#data && this.access.available;
	}

	get #invoices() {
		return this.access.finance ? (this.#data?.invoices ?? []) : [];
	}

	get hasInvoices() {
		return this.#invoices.some((v) => v.status !== 'draft' && v.status !== 'cancelled');
	}
	get hasRevenue() {
		return !revenueItems(this.#invoices, revenueRange(this.range, this.#today)).next().done;
	}
	get revenue() {
		if (this.range.kind === 'month') {
			const comparison = monthlyRevenue(this.#invoices, this.range.from, this.#today);
			return { current: comparison.current, change: null, comparison };
		}
		const current = revenue(this.#invoices, this.range);
		return { current, change: change(current, revenue(this.#invoices, shiftPeriod(this.range, -1))), comparison: null };
	}

	get series() {
		return revenueSeries(this.#invoices, revenueRange(this.range, this.#today), 6);
	}

	get receivables() {
		return receivablesByAge(this.#invoices, this.#today);
	}

	get clientRevenue() {
		const directory = this.#directory;
		const clients = directory?.clients ?? new Set<PartyId>();
		const unknown = this.#unknown;
		const names = reportNames(
			[...clients].map((id) => ({ id, name: directory?.names.get(id) ?? unknown })),
			unknown,
		);
		const range = revenueRange(this.range, this.#today);
		return revenueByClient(this.#invoices, range, {
			clients,
			appointments: needsAppointments(this.access) ? (this.#data?.appointments ?? []) : [],
		}).map((group) => ({ ...group, name: group.partyId ? (names.get(group.partyId) ?? unknown) : unknown }));
	}

	get overdue() {
		const names = this.#directory?.names;
		return overdue(this.#invoices, this.#today).map((row) => ({
			...row,
			name: names?.get(row.invoice.partyId) ?? '',
		}));
	}

	get balances() {
		const names = this.#directory?.names;
		return this.#invoices
			.flatMap((invoice) => {
				const balance = outstandingBalance(invoice);
				return balance ? [{ invoice, balance, name: names?.get(invoice.partyId) }] : [];
			})
			.sort((a, b) => a.invoice.dueDate.localeCompare(b.invoice.dueDate) || a.invoice.id.localeCompare(b.invoice.id));
	}
	get #completed() {
		const now = new Date(this.#instant);
		const dateOf = this.#dateOf,
			{ from, to } = this.range;
		const { physio, spitex } = this.access;
		if (!this.access.unbilled) return [];
		return (this.#data?.appointments ?? []).filter((row) => {
			if (!((physio && row.kind === 'physio') || (spitex && row.kind === 'spitex'))) return false;
			const date = dateOf(row.start);
			return date >= from && date < to && occurredCare(row, now);
		});
	}
	get hasAppointments() {
		return this.#completed.length > 0;
	}
	// A reserved draft does not yet set billedInvoiceId on its appointments.
	get #unreserved() {
		const linked = visitInvoices(this.#invoices);
		return this.#completed.filter((row) => !linked.has(row.id));
	}
	get unbilled() {
		return unbilled(this.#unreserved, new Date(this.#instant), this.#dateOf);
	}
	get pending() {
		const names = this.#directory?.names;
		return unbilledAppointments(this.#unreserved, new Date(this.#instant))
			.map((visit) => ({
				visit,
				name: visit.partyId ? names?.get(visit.partyId) : null,
				estimate: estimatedAmount(visit),
			}))
			.sort((a, b) => a.visit.start.localeCompare(b.visit.start));
	}
	get teamTotals() {
		const known = this.utilization.filter((r) => r.worked > 0);
		const work = known.reduce((sum, r) => sum + r.worked, 0);
		const care = known.reduce((sum, r) => sum + r.care, 0);
		return { care, worked: work, ratio: work ? care / work : null };
	}

	/** Care time against worked time for the team; only people who belong to the workspace. */
	get utilization() {
		const data = this.#data;
		if (!data || !this.access.team) return [];
		const worked = new Map<UserId, number>();
		const now = this.#instant;
		for (const block of data.blocks)
			if (block.kind === 'work' && block.date >= this.range.from && block.date < this.range.to)
				worked.set(block.userId, (worked.get(block.userId) ?? 0) + blockMinutes(block, now));
		const people = new Map(data.people.map((p) => [p.id, p]));
		return utilization(data.appointments, worked, this.range, new Date(now), this.#dateOf)
			.filter((row) => people.has(row.userId))
			.map((row) => ({ ...row, person: people.get(row.userId)! }));
	}
}
