import { orderWindow } from '@clinks/domain/care-order-window';
import { addDays } from '@clinks/domain/dates';
import type { CareOrder } from '@clinks/domain/care-services';
import { newId } from '@clinks/domain/ids';
import type { CalendarDate } from '@clinks/domain/records';
import type { CareOrderInput } from './care-services.svelte.ts';

/** Whitelist suggestions. A new order cannot inherit confirmations or a clinical assessment. */
export function proposeRenewal(source: CareOrder): CareOrderInput {
	return {
		doctor: source.doctor,
		diagnoses: '',
		assessedOn: null,
		validFrom: addDays(source.validUntil, 1),
		validUntil: '',
		items: source.items.map(({ category, activity, minutesPerMonth }) => ({
			id: newId(),
			category,
			activity,
			minutesPerMonth,
		})),
	};
}

/** Existing overlapping orders can still be viewed. Do not create another one from this guided action. */
export function conflictIn(orders: readonly CareOrder[], start: CalendarDate, end: CalendarDate) {
	if (!start) return null;
	return orders.find((o) => o.validFrom <= (end || start) && o.validUntil >= start) ?? null;
}

export function successor(orders: readonly CareOrder[], source: CareOrder) {
	// Apply the file's day rule even if an older, longer period extends past the current one.
	const selected = orderWindow(orders, source.partyId, addDays(source.validUntil, 1));
	return selected.kind === 'active' || selected.kind === 'upcoming' ? selected.order : null;
}
