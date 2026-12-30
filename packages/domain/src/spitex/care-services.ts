import { addMonths } from '../shared/dates.ts';
import type { AppointmentId, CareMonthId, CareOrderId, PartyId, UserId, VisitServiceId } from '../shared/ids.ts';
import type { SpitexService } from '../calendar/appointments.ts';
import type { CalendarDate, Rappen, TenantOwned, Timestamp } from '../shared/records.ts';
import { unreachable } from '../shared/unreachable.ts';

/**
 * Spitex services per visit (KLV Art. 7 Abs. 2): a) assessment, advice and coordination, b) examination and
 * treatment, c) basic care. The physician's order says how many minutes a month each service may take.
 */
export const klvCategories = ['a', 'b', 'c'] as const;
export type KlvCategory = (typeof klvCategories)[number];
export const isKlvCategory = (value: string): value is KlvCategory =>
	(klvCategories as readonly string[]).includes(value);

/**
 * What the health insurance pays per hour (KLV Art. 7a Abs. 1, unchanged for 2026: CHF 76.90, 63.00, 52.60).
 * Source: https://www.bag.admin.ch/de/krankenversicherung-pflegeleistungen
 */
export const klvHourlyRates = { a: 7690, b: 6300, c: 5260 } as const satisfies Record<KlvCategory, Rappen>;

/** The KLV category a planned visit's service bills under; housekeeping and support are not KLV care. */
export function klvCategoryOf(service: SpitexService): KlvCategory | null {
	switch (service) {
		case 'assessment':
			return 'a';
		case 'treatment_care':
			return 'b';
		case 'basic_care':
			return 'c';
		case 'housekeeping':
		case 'support':
			return null;
		default:
			return unreachable(service);
	}
}

export type CareOrderItem = { id: string; category: KlvCategory; activity: string; minutesPerMonth: number };

export type CareOrder = TenantOwned<CareOrderId> & {
	partyId: PartyId;
	doctor: string;
	referrerPartyId: PartyId | null;
	diagnoses: string;
	validFrom: CalendarDate;
	validUntil: CalendarDate;
	assessedOn: CalendarDate | null;
	items: CareOrderItem[];
};

export type VisitService = TenantOwned<VisitServiceId> & {
	appointmentId: AppointmentId;
	partyId: PartyId;
	userId: UserId;
	category: KlvCategory;
	activity: string;
	minutes: number;
	outsideOrder: boolean;
};

export type CareMonth = TenantOwned<CareMonthId> & {
	partyId: PartyId;
	/** The first of the month. */
	month: CalendarDate;
	reason: string;
	releasedBy: UserId | null;
	releasedAt: Timestamp | null;
};

/** Billed in units of five minutes, at least ten (KLV Art. 7a Abs. 2). */
export function billableMinutes(minutes: number): number {
	if (minutes <= 0) return 0;
	return Math.max(10, Math.ceil(minutes / 5) * 5);
}

export type OrderDates = Pick<CareOrder, 'id' | 'partyId' | 'validFrom' | 'validUntil'>;
export type OrderPeriod = OrderDates & Pick<CareOrder, 'items'>;
export type ServiceMinutes = Pick<VisitService, 'appointmentId' | 'partyId' | 'category' | 'minutes'>;

/**
 * The latest start wins on overlapping days, including both endpoints. Equal starts use the higher
 * UUIDv7 so database, demo and synced clients agree even when their input order differs.
 */
export function orderOn<Order extends OrderDates>(
	orders: readonly Order[],
	partyId: PartyId,
	date: CalendarDate,
): Order | undefined {
	let latest: Order | undefined;
	for (const order of orders) {
		if (order.partyId !== partyId || order.validFrom > date || order.validUntil < date) continue;
		if (!latest || order.validFrom > latest.validFrom || (order.validFrom === latest.validFrom && order.id > latest.id))
			latest = order;
	}
	return latest;
}

export type Minutes = Record<KlvCategory, number>;
export function totalMinutes(minutes: Minutes): number {
	return klvCategories.reduce((sum, key) => sum + minutes[key], 0);
}

const zero = (): Minutes => ({ a: 0, b: 0, c: 0 });

type VisitsById = Map<AppointmentId, { date: CalendarDate; minutes: Minutes }>;

export type ClientMonth = {
	partyId: PartyId;
	visits: number;
	uncoveredVisits: number;
	/** Each order used on at least one service day contributes its full monthly allowance once. */
	ordered: Minutes;
	/** Billable minutes per category: each visit's category total rounded up to units of five, at least ten. */
	recorded: Minutes;
	amount: Rappen;
	/** Recorded against ordered, as a fraction (0.06 = 6 % more); null without an order. */
	deviation: number | null;
};

/** A month per client: what the order allows, what was billed per category and what the insurance pays. */
export function monthSummary(
	orders: readonly OrderPeriod[],
	services: readonly ServiceMinutes[],
	/** Each visit's date in the tenant's time zone (`calendarDateIn`). */
	visitDates: ReadonlyMap<AppointmentId, CalendarDate>,
	month: CalendarDate,
): ClientMonth[] {
	const next = addMonths(month, 1);
	const visits = new Map<PartyId, VisitsById>();
	for (const service of services) {
		const { partyId, appointmentId, category, minutes } = service;
		const date = visitDates.get(appointmentId);
		if (!date || date < month || date >= next) continue;
		const byId: VisitsById = visits.get(partyId) ?? new Map();
		const visit = byId.get(appointmentId) ?? { date, minutes: zero() };
		visit.minutes[category] += minutes;
		byId.set(appointmentId, visit);
		visits.set(partyId, byId);
	}

	if (!visits.size) return [];
	// Discard periods outside the month once, before resolving the winning order for each visit day.
	const byParty = Object.groupBy(
		orders.filter((order) => order.validFrom < next && order.validUntil >= month),
		(order) => order.partyId,
	);
	return [...visits].map(([partyId, perVisit]) => {
		const clientOrders = byParty[partyId] ?? [];
		const counted = new Set<CareOrderId>();
		const ordered = zero();
		const recorded = zero();
		let uncoveredVisits = 0;
		for (const { date, minutes } of perVisit.values()) {
			for (const category of klvCategories) recorded[category] += billableMinutes(minutes[category]);
			const order = orderOn(clientOrders, partyId, date);
			if (!order) {
				uncoveredVisits++;
				continue;
			}
			if (counted.has(order.id)) continue;
			counted.add(order.id);
			for (const item of order.items) ordered[item.category] += item.minutesPerMonth;
		}
		const amount = klvCategories.reduce(
			(sum, category) => sum + Math.round((recorded[category] * klvHourlyRates[category]) / 60),
			0,
		);
		const allowance = totalMinutes(ordered);
		return {
			partyId,
			visits: perVisit.size,
			uncoveredVisits,
			ordered,
			recorded,
			amount,
			deviation: allowance > 0 ? (totalMinutes(recorded) - allowance) / allowance : null,
		};
	});
}

/** More than five percent over the order, or a visit without an order, needs a reason before the month is closed. */
export const deviationLimit = 0.05;
export function needsReason(month: Pick<ClientMonth, 'deviation'> & { uncoveredVisits?: number }): boolean {
	return (month.uncoveredVisits ?? 0) > 0 || month.deviation === null || month.deviation > deviationLimit;
}
