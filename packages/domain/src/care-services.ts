import { addMonths } from './dates.ts';
import type { AppointmentId, CareMonthId, CareOrderId, PartyId, UserId, VisitServiceId } from './ids.ts';
import type { SpitexService } from './appointments.ts';
import type { CalendarDate, Rappen, TenantOwned, Timestamp } from './records.ts';
import { unreachable } from './unreachable.ts';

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

/** The order in force on a day, the latest one when several overlap. */
export type OrderPeriod = Pick<CareOrder, 'partyId' | 'validFrom' | 'validUntil' | 'items'>;
export type ServiceMinutes = Pick<VisitService, 'appointmentId' | 'partyId' | 'category' | 'minutes'>;

export function orderOn<Order extends OrderPeriod>(
	orders: readonly Order[],
	partyId: PartyId,
	date: CalendarDate,
): Order | undefined {
	return orders
		.filter((o) => o.partyId === partyId && o.validFrom <= date && o.validUntil >= date)
		.sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0];
}

export type Minutes = Record<KlvCategory, number>;
const zero = (): Minutes => ({ a: 0, b: 0, c: 0 });

export type ClientMonth = {
	partyId: PartyId;
	visits: number;
	/** Ordered minutes of the month per category, from the order in force on the first of the month. */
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
	const inMonth = services.filter((s) => {
		const date = visitDates.get(s.appointmentId);
		return !!date && date >= month && date < next;
	});
	const parties = new Set(inMonth.map((s) => s.partyId));
	return [...parties].map((partyId) => {
		const perVisit = new Map<string, Minutes>();
		for (const s of inMonth.filter((s) => s.partyId === partyId)) {
			const minutes = perVisit.get(s.appointmentId) ?? zero();
			minutes[s.category] += s.minutes;
			perVisit.set(s.appointmentId, minutes);
		}
		const recorded = zero();
		for (const minutes of perVisit.values())
			for (const category of klvCategories) recorded[category] += billableMinutes(minutes[category]);
		const ordered = zero();
		const order = orderOn(orders, partyId, month) ?? orderOn(orders, partyId, addMonths(month, 1));
		for (const item of order?.items ?? []) ordered[item.category] += item.minutesPerMonth;
		const amount = klvCategories.reduce(
			(sum, category) => sum + Math.round((recorded[category] * klvHourlyRates[category]) / 60),
			0,
		);
		const total = (m: Minutes) => m.a + m.b + m.c;
		return {
			partyId,
			visits: perVisit.size,
			ordered,
			recorded,
			amount,
			deviation: total(ordered) > 0 ? (total(recorded) - total(ordered)) / total(ordered) : null,
		};
	});
}

/** More than five percent over the order, or no order at all, needs a reason before the month is closed. */
export const deviationLimit = 0.05;
export function needsReason(month: Pick<ClientMonth, 'deviation'>): boolean {
	return month.deviation === null || month.deviation > deviationLimit;
}
