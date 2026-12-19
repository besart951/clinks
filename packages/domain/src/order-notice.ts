import { orderOn, type OrderDates } from './care-services.ts';
import { renewalDays } from './care-order-window.ts';
import { addDays, daysBetween } from './dates.ts';
import type { PartyId } from './ids.ts';
import { canSetPartyRole, type RoleCheck } from './party-roles.ts';
import type { CalendarDate } from './records.ts';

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
