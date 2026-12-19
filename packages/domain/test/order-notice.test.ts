import { describe, expect, it } from 'vitest';
import type { OrderDates } from '../src/care-services.ts';
import type { CareOrderId, PartyId } from '../src/ids.ts';
import { plansOrders, renewalDue } from '../src/order-notice.ts';

const partyId = 'party-a' as PartyId;
const order: OrderDates = { id: 'order-a' as CareOrderId, partyId, validFrom: '2026-01-01', validUntil: '2026-03-31' };
describe('internal order review', () => {
	it('starts at thirty local days, includes the final day and stops at expiry', () => {
		for (const date of ['2025-12-31', '2026-02-28', '2026-04-01'])
			expect(renewalDue([order], partyId, date)).toBeNull();
		for (const date of ['2026-03-01', '2026-03-31']) expect(renewalDue([order], partyId, date)).toEqual(order);
	});
	it('uses the same next-day coverage rule for overlaps and ignores other clients', () => {
		const next = { ...order, id: 'order-b' as CareOrderId, validFrom: '2026-04-01', validUntil: '2026-06-30' };
		const due = (other: OrderDates) => renewalDue([order, other], partyId, '2026-03-01');
		expect(due(next)).toBeNull();
		expect(due({ ...next, validFrom: '2026-03-26' })).toBeNull();
		expect(due({ ...next, validFrom: '2026-04-02' })).toEqual(order);
		expect(due({ ...next, partyId: 'party-b' as PartyId })).toEqual(order);
	});
	it('requires the booked module, access to contacts and both planning permissions', () => {
		const required = ['contacts.read', 'spitex.read', 'spitex.write'];
		expect(plansOrders({ booked: (mod) => mod === 'spitex', grants: (p) => required.includes(p) })).toBe(true);
		expect(plansOrders({ booked: () => false, grants: () => true })).toBe(false);
		for (const denied of required) expect(plansOrders({ booked: () => true, grants: (p) => p !== denied })).toBe(false);
	});
});
