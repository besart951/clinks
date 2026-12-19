import { describe, expect, it } from 'vitest';
import type { Appointment } from '@clinks/domain/appointments';
import type { InvoiceId, PartyId, UserId } from '@clinks/domain/ids';
import { canReviewVisits, invoiceCandidate, visitsToBill } from '../src/lib/features/finance/unbilled-visits.ts';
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
