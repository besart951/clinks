import { orderOn, type OrderDates } from './care-services.ts';
import { renewalDays } from './care-order-window.ts';
import { addDays, daysBetween } from '../shared/dates.ts';
import type { PartyId } from '../shared/ids.ts';
import { canSetPartyRole, type RoleCheck } from '../contacts/party-roles.ts';
import type { CalendarDate } from '../shared/records.ts';

export const orderNoticeKey = 'ui.ws.notification.order_expiring';

export function plansOrders(check: RoleCheck) {
	return check.grants('contacts.read') && canSetPartyRole('client', check);
}

/** Like the order review, using dates only. An order covering the next day
 * (including an overlapping order) removes the need to ask for a renewal. */
export function renewalDue(orders: readonly OrderDates[], partyId: PartyId, day: CalendarDate) {
	const current = orderOn(orders, partyId, day);
	if (!current || daysBetween(day, current.validUntil) > renewalDays) return null;
	return orderOn(orders, partyId, addDays(current.validUntil, 1)) ? null : current;
}

/** An overlapping order can cover only the same client's next day. */
export function renewalsDue(orders: readonly OrderDates[], day: CalendarDate): ReadonlyMap<string, OrderDates> {
	const due = new Map<string, OrderDates>();
	for (const [party, periods] of Map.groupBy(orders, (period) => period.partyId)) {
		const order = renewalDue(periods, party, day);
		if (order) due.set(order.id, order);
	}
	return due;
}

/** Resolving a link and retiring it must agree on which version is still due. */
export function currentOrderNotice(
	notice: { orderId: string; validUntil: CalendarDate; threshold: number },
	due: ReadonlyMap<string, OrderDates>,
) {
	return notice.threshold === renewalDays && due.get(notice.orderId)?.validUntil === notice.validUntil;
}
