import { describe, expect, it } from 'vitest';
import type { Appointment } from '../src/appointments.ts';
import type { AppointmentId, PartyId, TenantId } from '../src/ids.ts';
import { missingVisitServices } from '../src/missing-services.ts';

const tenantId = 'tenant' as TenantId;
const partyId = 'client' as PartyId;
const scope = { tenantId, month: '2026-11-01', timeZone: 'Europe/Zurich' };
const first = {
	id: 'first' as AppointmentId,
	tenantId,
	partyId,
	kind: 'spitex',
	status: 'done',
	service: 'basic_care',
	start: '2026-10-31T23:05:00Z',
} as const;
const second = {
	...first,
	id: 'second' as AppointmentId,
	service: 'assessment',
	start: '2026-11-30T22:59:00Z',
} as const;
const line = {
	tenantId,
	partyId,
	appointmentId: first.id,
	category: 'c',
	activity: 'Mobilisation',
	minutes: 10,
} as const;

describe('monthly missing service records', () => {
	it('counts visits once, includes the whole local month and accepts multiple actual services', () => {
		const visits = [second, first, first];
		const gaps = missingVisitServices(scope, visits, []);
		expect(gaps.map(({ visit, category }) => [visit.id, category])).toEqual([
			['first', 'c'],
			['second', 'a'],
		]);
		expect(missingVisitServices(scope, visits, [line])).toEqual([gaps[1]]);
		expect(missingVisitServices(scope, visits, [line, { ...line, minutes: 20 }])).toEqual([gaps[1]]);
		expect(missingVisitServices(scope, visits, [line, { ...line, appointmentId: second.id }])).toEqual([]);
		expect(missingVisitServices(scope, [{ ...first, service: 'treatment_care' }], [])[0].category).toBe('b');
	});

	it('ignores ineligible visits and dates outside the tenant month', () => {
		const changes: Partial<Appointment>[] = [
			{ status: 'cancelled' },
			{ status: 'planned' },
			{ status: 'confirmed' },
			{ partyId: null },
			{ kind: 'physio' },
			{ service: 'general' },
			{ service: null },
			{ service: 'housekeeping' },
			{ service: 'support' },
			{ tenantId: 'other' as TenantId },
			{ start: '2026-10-31T22:59:00Z' },
			{ start: '2026-11-30T23:00:00Z' },
		];
		for (const change of changes) expect(missingVisitServices(scope, [{ ...first, ...change }], [])).toEqual([]);
	});

	it('requires a valid line for the same tenant, visit and client', () => {
		const lines = [
			{ ...line, tenantId: 'other' as TenantId },
			{ ...line, partyId: 'other' as PartyId },
			{ ...line, appointmentId: second.id },
			{ ...line, activity: ' ' },
			{ ...line, activity: 'x'.repeat(201) },
			...[0, 601, 1.5].map((minutes) => ({ ...line, minutes })),
		];
		expect(missingVisitServices(scope, [first], lines)).toHaveLength(1);
	});
});
