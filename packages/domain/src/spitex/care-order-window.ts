import { orderOn, type CareOrder } from './care-services.ts';
import { addDays, daysBetween } from '../shared/dates.ts';
import type { PartyId } from '../shared/ids.ts';
import type { CalendarDate } from '../shared/records.ts';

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

export type OrderReview =
	| {
			kind: 'expiring';
			status: Extract<OrderWindow, { kind: 'active' }>;
			next: CareOrder | null;
			gapDays: number | null;
	  }
	| { kind: 'expired'; status: { kind: 'expired'; order: CareOrder }; next: CareOrder | null; gapDays: number | null }
	| { kind: 'missing'; status: { kind: 'missing'; order: null }; next: null; gapDays: null };

/** A follow-up that also covers the first day after the end prevents a gap.
 * The same selection as in the file and the monthly ledger resolves overlaps. */
export function followUp(orders: readonly CareOrder[], current: CareOrder) {
	const after = addDays(current.validUntil, 1);
	const continuous = orderOn(orders, current.partyId, after);
	if (continuous) return { next: continuous, gapDays: 0 };
	const upcoming = orderWindow(orders, current.partyId, after);
	if (upcoming.kind === 'upcoming')
		return { next: upcoming.order, gapDays: daysBetween(after, upcoming.order.validFrom) };
	return { next: null, gapDays: null };
}

/** Only show a future order in the expired list if there was actually a prior end. */
export function orderReview(orders: readonly CareOrder[], partyId: PartyId, today: CalendarDate): OrderReview | null {
	const current = orderWindow(orders, partyId, today);
	if (current.kind === 'missing') return { kind: 'missing', status: current, next: null, gapDays: null };
	if (current.kind === 'active') {
		if (current.days > renewalDays) return null;
		return { kind: 'expiring', status: current, ...followUp(orders, current.order) };
	}
	const past =
		current.kind === 'upcoming'
			? orderWindow(
					orders.filter((o) => o.validUntil < today),
					partyId,
					today,
				)
			: current;
	if (past.kind !== 'expired') return null;
	return { kind: 'expired', status: { kind: 'expired', order: past.order }, ...followUp(orders, past.order) };
}
