import { describe, expect, it } from 'vitest';
import type { Appointment } from '@clinks/domain/appointments';
import type { Invoice } from '@clinks/domain/invoices';
import type { CareMonth, VisitService } from '@clinks/domain/care-services';
import type { AppointmentId, InvoiceId, PartyId, UserId } from '@clinks/domain/ids';
import {
	billingPeriod,
	reviewVisits,
	canReviewVisits,
	invoiceCandidate,
	visitsToBill,
} from '../src/lib/features/finance/unbilled-visits.ts';
import { dashboardHints } from '../src/lib/features/dashboard/dashboard.svelte.ts';

const now = new Date('2026-11-23T09:00:00Z');
const client = 'client' as PartyId;
const invoice = 'invoice' as InvoiceId;
const entry = (fields: Partial<Appointment> = {}) =>
	({
		kind: 'spitex',
		partyId: client,
		start: '2026-11-20T10:00:00Z',
		status: 'done',
		billedInvoiceId: null,
		...fields,
	}) as Appointment;

describe('unbilled Spitex visits', () => {
	it('counts completed visits per client in chronological order and tracks the invoice link', () => {
		const first = entry({ start: '2026-11-15T10:00:00Z' });
		const last = entry();
		const other = entry({ partyId: 'second' as PartyId });
		const rows = [
			last,
			other,
			first,
			entry({ status: 'cancelled' }),
			entry({ status: 'confirmed' }),
			entry({ status: 'planned' }),
			entry({ partyId: null }),
			entry({ billedInvoiceId: invoice }),
			entry({ start: '2026-11-25T12:00:00Z' }),
			entry({ kind: 'physio' }),
		];
		const groups = () => visitsToBill(rows, now);
		expect([...groups()]).toEqual([
			[client, [first, last]],
			[other.partyId, [other]],
		]);
		expect(first).toMatchObject({ billedInvoiceId: null });
		first.billedInvoiceId = invoice;
		expect(groups().get(client)).toEqual([last]);
		first.billedInvoiceId = null;
		expect(groups().get(client)).toEqual([first, last]);
		expect(invoiceCandidate(entry({ status: 'planned' }))).toBe(true);
		expect(invoiceCandidate(entry({ status: 'cancelled' }))).toBe(false);
	});

	it('keeps Physio hints separate even for the same person', () => {
		const hints = dashboardHints({
			appointments: [entry(), entry({ kind: 'physio' })],
			tasks: [],
			invoices: [],
			contacts: new Map(),
			me: 'me' as UserId,
			now,
		});
		expect(hints).toMatchObject([{ kind: 'billing', params: { count: 1 }, path: '/physio/client' }]);
	});

	it('requires both modules and read access to finance, Spitex and the calendar', () => {
		const access = (missing: string) => canReviewVisits({ can: (p) => p !== missing, hasModule: (m) => m !== missing });
		expect(access('')).toBe(true);
		for (const missing of ['finance', 'spitex', 'calendar.read', 'spitex.read', 'finance.read'])
			expect(access(missing)).toBe(false);
	});
});

it('counts each visit once in its local month and separates missing, cancelled and linked records', () => {
	const visit = (id: string, fields: Partial<Appointment> = {}) =>
		entry({ id: id as AppointmentId, end: '2026-11-20T10:30:00Z', ...fields });
	const one = visit('one');
	const earlier = visit('early', { start: '2026-10-25T07:00:00Z', end: '2026-10-25T07:30:00Z' });
	const claimed = visit('draft', { start: '2026-10-31T23:30:00Z', end: '2026-11-01T00:00:00Z' });
	const appointments = [
		one,
		earlier,
		claimed,
		visit('missing'),
		visit('cancelled', { status: 'cancelled' }),
		visit('billed', { billedInvoiceId: invoice }),
		visit('other', { partyId: 'outside' as PartyId }),
	];
	const services = [one, one, one, earlier, claimed].map(
		({ id }) => ({ appointmentId: id, partyId: client, minutes: 15 }) as VisitService,
	);
	const draft = { id: invoice, kind: 'invoice', appointmentIds: [claimed.id], status: 'draft' } as Invoice;
	const invoices = [
		draft,
		{ ...draft, appointmentIds: [one.id], status: 'cancelled' as const },
		{ ...draft, kind: 'credit_note' as const, appointmentIds: [one.id] },
	];
	const rows = reviewVisits({
		partyId: client,
		appointments,
		services,
		invoices,
		months: [{ partyId: client, month: '2026-10-01' } as CareMonth],
		zone: 'Europe/Zurich',
		now,
	});
	const period = billingPeriod(rows, '2026-11-01', '2026-11-30');
	expect(period.ready).toMatchObject([{ visit: one, closed: false, minutes: 45, estimate: 3840 }]);
	expect(period.minutes).toBe(45);
	expect(period.linked.map((row) => row.visit.id)).toEqual(['draft', 'billed']);
	expect(period.missing.map((row) => row.visit.id)).toEqual(['missing']);
	expect(billingPeriod(rows, '', '2026-10-31').ready).toMatchObject([{ visit: earlier, closed: true }]);
	expect(billingPeriod(rows, '', '').minutes).toBe(60);
	expect(visitsToBill([one, claimed], now, invoices).get(client)).toEqual([one]);
});
