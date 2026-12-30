import type { CareOrderId, PartyId } from '../shared/ids.ts';
import { orderOn, type OrderPeriod } from './care-services.ts';
import type { CalendarDate } from '../shared/records.ts';

/** Closed visits must keep both the order they used (including none) and its positions.
 * A later period in the same month is harmless if it changes no service day. */
export function affectsClosedVisits(
	orders: readonly OrderPeriod[],
	partyId: PartyId,
	days: Iterable<CalendarDate>,
	change: { id: CareOrderId; after: OrderPeriod | null },
) {
	const updated = orders.filter((o) => o.id !== change.id);
	if (change.after) updated.push(change.after);
	for (const day of days) {
		const old = orderOn(orders, partyId, day);
		const next = orderOn(updated, partyId, day);
		if (old?.id !== next?.id) return true;
		if (old && next && old.id === change.id && !sameItems(old, next)) return true;
	}
	return false;
}

function sameItems(a: OrderPeriod, b: OrderPeriod) {
	return (
		a.items.length === b.items.length &&
		a.items.every((item, index) => {
			const other = b.items[index];
			return (
				item.id === other.id &&
				item.category === other.category &&
				item.activity === other.activity &&
				item.minutesPerMonth === other.minutesPerMonth
			);
		})
	);
}
