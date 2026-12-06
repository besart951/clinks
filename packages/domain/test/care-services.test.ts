import { describe, expect, it } from 'vitest';
import {
	billableMinutes,
	klvCategoryOf,
	monthSummary,
	needsReason,
	orderOn,
	type CareOrder,
	type VisitService,
} from '../src/care-services.ts';
import type { AppointmentId, PartyId } from '../src/ids.ts';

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

describe('care services', () => {
	it('bills in units of five minutes, at least ten', () => {
		expect([0, 3, 10, 11, 15, 22].map(billableMinutes)).toEqual([0, 10, 10, 15, 15, 25]);
	});

	it('maps planned services to KLV categories', () => {
		expect(
			['assessment', 'treatment_care', 'basic_care', 'housekeeping'].map((s) => klvCategoryOf(s as never)),
		).toEqual(['a', 'b', 'c', null]);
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
