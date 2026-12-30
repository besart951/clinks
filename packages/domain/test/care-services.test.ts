import { orderReview, orderWindow } from '../src/spitex/care-order-window.ts';
import { describe, expect, it } from 'vitest';
import { affectsClosedVisits } from '../src/spitex/closed-care.ts';
import {
	billableMinutes,
	klvCategoryOf,
	monthSummary,
	needsReason,
	orderOn,
	type CareOrder,
	type VisitService,
} from '../src/spitex/care-services.ts';
import { monthBudget } from '../src/spitex/care-budget.ts';
import type { AppointmentId, PartyId } from '../src/shared/ids.ts';

const party = 'p1' as PartyId;
const order = (overrides: Partial<CareOrder> = {}): CareOrder => ({
	id: 'o1' as CareOrder['id'],
	tenantId: 't' as CareOrder['tenantId'],
	revision: 1,
	createdAt: '',
	updatedAt: '',
	partyId: party,
	doctor: 'Dr. Meier',
	referrerPartyId: null,
	diagnoses: '',
	validFrom: '2026-10-01',
	validUntil: '2027-03-31',
	assessedOn: null,
	items: [
		{ id: 'i1', category: 'b', activity: 'Medikamente', minutesPerMonth: 300 },
		{ id: 'i2', category: 'c', activity: 'Körperpflege', minutesPerMonth: 200 },
	],
	...overrides,
});
const service = (appointmentId: string, category: VisitService['category'], minutes: number): VisitService => ({
	id: crypto.randomUUID() as VisitService['id'],
	tenantId: 't' as VisitService['tenantId'],
	revision: 1,
	createdAt: '',
	updatedAt: '',
	appointmentId: appointmentId as AppointmentId,
	partyId: party,
	userId: 'u' as VisitService['userId'],
	category,
	activity: 'x',
	minutes,
	outsideOrder: false,
});

describe('order at the tenant calendar date', () => {
	it.each([
		['2026-11-22', 'expired', null],
		['2026-11-23', 'active', 0],
		['2026-11-24', 'active', 1],
		['2026-12-23', 'active', 30],
		['2026-12-24', 'active', 31],
	] as const)('distinguishes an end on %s', (validUntil, kind, days) => {
		const status = orderWindow([order({ validFrom: '2026-10-01', validUntil })], party, '2026-11-23');
		expect(status.kind).toBe(kind);
		expect(status.kind === 'active' ? status.days : null).toBe(days);
	});
	it('shows the nearest future start, last expiry or no history for the selected person', () => {
		const past = order({ validFrom: '2026-10-01', validUntil: '2026-11-10' });
		const latest = order({ validFrom: '2026-09-01', validUntil: '2026-11-11' });
		const soon = order({ validFrom: '2026-11-20' });
		const later = order({ validFrom: '2026-11-24' });
		const day = '2026-11-12';
		expect(orderWindow([later, past, soon], party, day)).toEqual({ kind: 'upcoming', order: soon });
		expect(orderWindow([past, latest], party, day)).toEqual({ kind: 'expired', order: latest });
		expect(orderWindow([past, latest, soon], 'other' as CareOrder['partyId'], day)).toEqual({
			kind: 'missing',
			order: null,
		});
		expect(orderWindow([latest, later, soon], party, '2026-11-21').order).toBe(soon);
	});
	it('counts calendar days over the spring clock change', () => {
		expect(
			orderWindow([order({ validFrom: '2026-03-28', validUntil: '2026-03-30' })], party, '2026-03-28'),
		).toMatchObject({ days: 2 });
	});
});

describe('orders on closed service days', () => {
	const current = order({ validUntil: '2026-11-15' });
	const next = order({ id: 'o2' as CareOrder['id'], validFrom: '2026-11-16' });
	const changes = (days: string[], after: CareOrder | null) =>
		affectsClosedVisits([current], party, days, { id: after?.id ?? current.id, after });
	it('permits a later order, keeps the original service, and protects previously uncovered visits', () => {
		expect(changes(['2026-11-15'], next)).toBe(false);
		expect(changes(['2026-11-15', '2026-11-16'], next)).toBe(true);
		expect(changes(['2026-11-15'], { ...next, validFrom: '2026-11-15' })).toBe(true);
		expect(changes(['2026-11-16'], { ...next, partyId: 'p2' as PartyId })).toBe(false);
	});
	it('permits an exact retry or a harmless date change but blocks deletion and budget changes', () => {
		expect(changes(['2026-11-15'], null)).toBe(true);
		expect(changes(['2026-11-15'], structuredClone(current))).toBe(false);
		expect(changes(['2026-11-14'], { ...current, validUntil: '2026-11-14' })).toBe(false);
		expect(changes(['2026-11-14'], { ...current, items: [] })).toBe(true);
		expect(
			changes(['2026-11-15'], {
				...current,
				items: current.items.map((i) => ({ ...i, minutesPerMonth: i.minutesPerMonth + 1 })),
			}),
		).toBe(true);
	});
});

describe('care services', () => {
	it('bills in units of five minutes, at least ten', () => {
		expect([0, 3, 10, 11, 15, 22].map(billableMinutes)).toEqual([0, 10, 10, 15, 15, 25]);
	});

	it('maps planned services to KLV categories', () => {
		expect((['assessment', 'treatment_care', 'basic_care', 'housekeeping'] as const).map(klvCategoryOf)).toEqual([
			'a',
			'b',
			'c',
			null,
		]);
	});

	it('keeps the allowances of different clients separate on both edges of a month', () => {
		const second = 'p2' as PartyId;
		const dates = new Map<AppointmentId, string>([
			['first' as AppointmentId, '2026-11-01'],
			['last' as AppointmentId, '2026-11-30'],
		]);
		const orders = [
			order({ validUntil: '2026-11-01' }),
			order({
				partyId: second,
				id: 'o2' as CareOrder['id'],
				validFrom: '2026-11-30',
				items: [{ id: 'b', category: 'b', activity: 'Medikamente', minutesPerMonth: 45 }],
			}),
			order({ partyId: second, id: 'o3' as CareOrder['id'], validFrom: '2026-12-01' }),
			order({ id: 'o4' as CareOrder['id'], validUntil: '2026-10-31' }),
		];
		const services = [{ ...service('last', 'b', 23), partyId: second }, service('first', 'b', 19)];
		const actual = monthSummary(orders, services, dates, '2026-11-01');
		expect(actual).toMatchObject([
			{ partyId: second, ordered: { b: 45 }, recorded: { b: 25 }, uncoveredVisits: 0 },
			{ partyId: party, ordered: { b: 300 }, recorded: { b: 20 }, uncoveredVisits: 0 },
		]);
		expect(monthSummary(orders.toReversed(), services, dates, '2026-11-01')).toEqual(actual);
	});

	it('updates the allowance when another line arrives for the same visit', () => {
		const dates = new Map([['v1' as AppointmentId, '2026-11-12']]);
		const services = [service('v1', 'b', 8)];
		const summary = () => monthSummary([order()], services, dates, '2026-11-01')[0];
		expect(monthBudget(summary()).categories.b.remaining).toBe(290);
		services.push(service('v1', 'b', 4));
		const corrected = summary();
		expect(monthBudget(corrected).categories.b.remaining).toBe(285);
		expect(corrected.amount).toBe(1575);
		expect(needsReason(corrected)).toBe(false);
	});
	it('takes the latest order in force', () => {
		const later = order({ id: 'o2' as CareOrder['id'], validFrom: '2026-12-01' });
		expect(orderOn([order(), later], party, '2026-12-05')?.id).toBe('o2');
		expect(orderOn([order(), later], party, '2026-11-05')?.id).toBe('o1');
		expect(orderOn([order()], party, '2027-05-01')).toBeUndefined();
	});

	it('sums a client’s month per category, rounds per visit and prices it', () => {
		const dates = new Map<AppointmentId, string>([
			['v1' as AppointmentId, '2026-11-03'],
			['v2' as AppointmentId, '2026-11-10'],
			['v3' as AppointmentId, '2026-12-01'],
		]);
		const [month] = monthSummary(
			[order()],
			[
				service('v1', 'b', 8),
				service('v1', 'b', 4),
				service('v1', 'c', 20),
				service('v2', 'b', 3),
				service('v3', 'b', 60),
			],
			dates,
			'2026-11-01',
		);
		// v1: b 12 → 15, c 20; v2: b 3 → 10.
		expect(month.recorded).toEqual({ a: 0, b: 25, c: 20 });
		expect(month.visits).toBe(2);
		expect(month.amount).toBe(Math.round((25 * 6300) / 60) + Math.round((20 * 5260) / 60));
		expect(month.deviation).toBeCloseTo(45 / 500 - 1);
		expect(needsReason(month)).toBe(false);
		expect(needsReason({ deviation: 0.06 })).toBe(true);
		expect(needsReason({ deviation: null })).toBe(true);
	});
});

const period = (validFrom: string, validUntil: string, minutesPerMonth = 60) =>
	order({
		id: validFrom as CareOrder['id'],
		validFrom,
		validUntil,
		items: [{ id: 'i', category: 'b', activity: 'Medikamente', minutesPerMonth }],
	});
const november = (orders: CareOrder[], days: string[], minutes = 20) => {
	const services = days.map((_, i) => service(String(i), 'b', minutes));
	const dates = new Map(services.map((s, i) => [s.appointmentId, '2026-11-' + days[i]]));
	return monthSummary(orders, services, dates, '2026-11-01')[0];
};

describe('monthly allowances by local visit day', () => {
	it('uses the November order even if neither first of the month is covered', () => {
		const summary = november([period('2026-11-10', '2026-11-20')], ['15']);
		expect(summary.recorded.b).toBe(20);
		expect(summary.ordered.b).toBe(60);
		expect(needsReason(summary)).toBe(false);
	});

	it('cannot close November without a reason using a December order', () => {
		const summary = november([period('2026-12-01', '2026-12-31')], ['15']);
		expect(summary.ordered.b).toBe(0);
		expect(needsReason(summary)).toBe(true);
	});

	it('counts each used order once across inclusive boundaries, visits and a mid-month change', () => {
		const orders = [period('2026-11-01', '2026-11-15'), period('2026-11-16', '2026-11-30', 120)];
		expect(november(orders, ['01', '15', '16', '17', '30']).ordered.b).toBe(180);
		expect(november(orders, ['16', '30']).ordered.b).toBe(120);
	});

	it('resolves overlapping versions per visit, including equal starts, regardless of input order', () => {
		const old = period('2026-11-01', '2026-11-30');
		const recent = period('2026-11-10', '2026-11-20', 120);
		const latest = { ...period('2026-11-10', '2026-11-20', 140), id: 'z' as CareOrder['id'] };
		for (const orders of [
			[old, recent, latest],
			[latest, old, recent],
		]) {
			expect(november(orders, ['10', '20']).ordered.b).toBe(140);
			expect(november(orders, ['09', '10', '20', '21']).ordered.b).toBe(200);
		}
	});

	it('does not silently cover a gap with unused minutes of a later order', () => {
		const row = november([period('2026-11-10', '2026-11-20')], ['09', '10']);
		expect(row.uncoveredVisits).toBe(1);
		expect(row.ordered.b).toBe(60);
		expect(needsReason(row)).toBe(true);
	});

	it('does not borrow an order from January or another party, and ignores undated visits', () => {
		const dates = new Map<AppointmentId, string>([
			['d' as AppointmentId, '2026-12-31'],
			['j' as AppointmentId, '2027-01-01'],
		]);
		const orders = [period('2027-01-01', '2027-01-31'), { ...order(), partyId: 'other' as CareOrder['partyId'] }];
		const services = ['d', 'j', 'unknown'].map((id) => service(id, 'b', 20));
		const [december] = monthSummary(orders, services, dates, '2026-12-01');
		expect(december.visits).toBe(1);
		expect(december.ordered.b).toBe(0);
		expect(needsReason(december)).toBe(true);
		expect(monthSummary(orders, services, dates, '2027-01-01')[0].ordered.b).toBe(60);
	});

	it('checks the five percent threshold after rounding each visit', () => {
		const orders = [period('2026-11-15', '2026-11-15', 100)];
		expect(needsReason(november(orders, ['15'], 101))).toBe(false);
		expect(needsReason(november(orders, ['15'], 106))).toBe(true);
	});
});

describe('active client renewal list', () => {
	const day = '2026-11-23';
	const ends = (validUntil: string) => order({ validUntil });
	it.each([
		['2026-11-22', 'expired'],
		['2026-11-23', 'expiring'],
		['2026-11-24', 'expiring'],
		['2026-12-23', 'expiring'],
		['2026-12-24', null],
	] as const)('selects bounds ending %s', (until, kind) => {
		expect(orderReview([ends(until)], party, day)?.kind ?? null).toBe(kind);
	});
	it('distinguishes a continuous period, a later start, a gap in progress and someone without a history', () => {
		const older = ends('2026-11-20');
		const last = ends(day);
		const next = order({ id: 'o2' as CareOrder['id'], validFrom: '2026-11-24' });
		const delayed = order({ id: 'o3' as CareOrder['id'], validFrom: '2026-11-28' });
		expect(orderReview([older, delayed, next, last], party, day)).toMatchObject({ kind: 'expiring', next, gapDays: 0 });
		expect(orderReview([delayed, last], party, day)).toMatchObject({ kind: 'expiring', next: delayed, gapDays: 4 });
		expect(orderReview([older, delayed, last], party, '2026-11-26')).toMatchObject({
			kind: 'expired',
			status: { order: last },
			next: delayed,
			gapDays: 4,
		});
		expect(orderReview([delayed], party, day)).toBeNull();
		expect(orderReview([delayed], 'other' as PartyId, day)).toMatchObject({ kind: 'missing' });
		expect(orderReview([next, last], party, '2026-11-24')).toBeNull();
	});
	it('uses the actual order on the next day, including subsequent coverage by an older order', () => {
		const older = order({ validFrom: '2026-01-01' });
		const end = ends(day);
		expect(orderReview([end, older], party, day)).toMatchObject({ kind: 'expiring', next: older, gapDays: 0 });
		expect(orderReview([end, { ...older, partyId: 'other' as PartyId }], party, day)).toMatchObject({
			kind: 'expiring',
			next: null,
			gapDays: null,
		});
	});
});
