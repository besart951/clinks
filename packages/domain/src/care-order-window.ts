import { orderOn, type CareOrder } from './care-services.ts';
import { daysBetween } from './dates.ts';
import type { PartyId } from './ids.ts';
import type { CalendarDate } from './records.ts';

export const renewalDays = 30;
export type OrderWindow =
	| { kind: 'active'; order: CareOrder; days: number }
	| { kind: 'upcoming' | 'expired'; order: CareOrder }
	| { kind: 'missing'; order: null };

/** A current order takes precedence. In a gap show the nearest start, otherwise the most recent end. */
export function orderWindow(orders: readonly CareOrder[], partyId: PartyId, today: CalendarDate): OrderWindow {
	const client = orders.filter((o) => o.partyId === partyId);
	const active = orderOn(client, partyId, today);
	if (active) return { kind: 'active', order: active, days: daysBetween(today, active.validUntil) };
	let next: CareOrder | undefined;
	let last: CareOrder | undefined;
	for (const candidate of client) {
		if (candidate.validFrom > today) {
			if (
				!next ||
				candidate.validFrom < next.validFrom ||
				(candidate.validFrom === next.validFrom && candidate.id > next.id)
			)
				next = candidate;
		} else if (
			!last ||
			candidate.validUntil > last.validUntil ||
			(candidate.validUntil === last.validUntil && candidate.id > last.id)
		)
			last = candidate;
	}
	if (next) return { kind: 'upcoming', order: next };
	if (last) return { kind: 'expired', order: last };
	return { kind: 'missing', order: null };
}
