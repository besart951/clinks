import { describe, expect, it } from 'vitest';
import type { OrderDates } from '../src/spitex/care-services.ts';
import type { CareOrderId, PartyId } from '../src/shared/ids.ts';
import { currentOrderNotice, plansOrders, renewalDue, renewalsDue } from '../src/spitex/order-notice.ts';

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
	it('links the right client to a still outstanding renewal at the original threshold', () => {
		const other = { ...order, id: 'b' as CareOrderId, partyId: 'other' as PartyId };
		const next = { ...other, id: 'follow' as CareOrderId, validFrom: '2026-04-01', validUntil: '2026-05-30' };
		const due = renewalsDue([other, order, next], '2026-03-31');
		expect([...due.values()]).toEqual([order]);
		const notice = { orderId: order.id, threshold: 30, validUntil: order.validUntil };
		expect(currentOrderNotice(notice, due)).toBe(true);
		expect(currentOrderNotice({ ...notice, orderId: other.id }, due)).toBe(false);
		expect(currentOrderNotice({ ...notice, threshold: 45 }, due)).toBe(false);
		expect(currentOrderNotice({ ...notice, validUntil: '2026-03-30' }, due)).toBe(false);
	});
	it('requires the booked module, access to contacts and both planning permissions', () => {
		const required = ['contacts.read', 'spitex.read', 'spitex.write'];
		expect(plansOrders({ booked: (mod) => mod === 'spitex', grants: (p) => required.includes(p) })).toBe(true);
		expect(plansOrders({ booked: () => false, grants: () => true })).toBe(false);
		for (const denied of required) expect(plansOrders({ booked: () => true, grants: (p) => p !== denied })).toBe(false);
	});
});
