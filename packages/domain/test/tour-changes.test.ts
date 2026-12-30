import { expect, it } from 'vitest';
import { matchesSeries, planDelta, visitMutationFields, type Occurrence } from '../src/spitex/tour-changes.ts';
const from = '2027-02-01',
	zone = 'Europe/Zurich';
const old = { id: 'series', startsOn: from, endsOn: '2027-02-05', weekdays: [1, 2, 3, 4, 5] };
const change = {
	id: old.id,
	revision: 1,
	single: false,
	values: { ...old, title: 'Neu', notes: '', durationMinutes: 30, arrivalWindow: null, startTime: '09:00' },
};
function row(day: number): Occurrence {
	const date = '2027-02-0' + day;
	return {
		id: String(day),
		revision: 1,
		start: date + 'T07:00Z',
		end: date + 'T07:30Z',
		visitOrigin: { date, revision: 1 },
		seriesId: old.id,
		title: 'Alt',
		service: null,
		notes: '',
		arrivalWindow: null,
		status: 'planned',
		assigneeId: null,
		billedInvoiceId: null,
	};
}
it('leaves manual, reserved, completed, billed and cancelled occurrences untouched', () => {
	const rows = [
		{ ...row(1), revision: 2 },
		{ ...row(2), reserveState: 'open' },
		{ ...row(3), status: 'done' },
		{ ...row(4), billedInvoiceId: 'bill' },
		{ ...row(5), status: 'cancelled' },
	];
	const delta = planDelta([change], rows, from, zone);
	expect(delta?.summary.protected).toBe(5);
	expect(delta?.mutations).toHaveLength(0);
});
it('does not replace a moved visit or duplicate a legacy visit of uncertain origin', () => {
	const moved = { ...row(1), revision: 2, start: '2027-02-06T07:00Z', end: '2027-02-06T07:30Z' };
	const rows = [row(2), row(3), row(4), row(5)];
	for (const originalDay of [from, null]) {
		const delta = planDelta(
			[change],
			[...rows, { ...moved, visitOrigin: originalDay ? { date: originalDay, revision: 1 } : null }],
			from,
			zone,
			[old],
		);
		expect(delta?.summary).toMatchObject({ updated: 4, protected: 1, created: 0, removed: 0 });
	}
});

it('limits week changes to open occurrences through Sunday, without creating missing visits', () => {
	const rows = [row(1), row(3), { ...row(4), assigneeId: 'u' }, row(7), row(8)];
	const delta = planDelta([{ ...change, weekOnly: true }], rows, '2027-02-03', zone, [old]);
	expect(delta?.mutations.map((m) => m.date)).toEqual(['2027-02-03', '2027-02-07']);
	expect(delta?.summary).toMatchObject({ protected: 1, created: 0, removed: 0, updated: 2 });
});
it('preserves occurrence identity and rejects a simultaneous edit to its series', () => {
	const one = { ...change, id: '1', single: true, values: { ...change.values, endsOn: from } };
	expect(planDelta([one], [row(1)], from, zone)?.mutations[0].existing?.id).toBe('1');
	expect(planDelta([one, change], [row(1)], from, zone)).toBeNull();
	expect(planDelta([one], [{ ...row(1), assigneeId: 'u' }], from, zone)).toBeNull();
});

import { missingWeeklyDates, projectedEnd, scheduledOn } from '../src/spitex/visit-needs.ts';
it('keeps the weekly calendar rhythm across a year and daylight saving, including the final day', () => {
	const startsOn = '2026-12-21',
		until = '2027-03-29';
	const need = {
		startsOn,
		endsOn: projectedEnd(startsOn, until),
		weekdays: [1],
		intervalWeeks: 2,
		weeklyPlan: { until },
	};
	expect(need.endsOn).toBe('2027-03-23');
	expect(scheduledOn(need, '2027-03-29')).toBe(true);
	expect(scheduledOn(need, '2027-04-12')).toBe(false);
	expect(missingWeeklyDates(need, '2027-03-01', '2027-04-15', new Set(['2027-03-15']))).toEqual([
		'2027-03-01',
		'2027-03-29',
	]);
	expect(missingWeeklyDates({ ...need, weeklyPlan: null }, '2027-03-01', '2027-04-15', new Set())).toEqual([]);
});
it('withdraws one weekday and changes another without touching assigned visits or earlier dates', () => {
	const values = {
		...change.values,
		weekdays: [1, 2],
		endsOn: '2027-02-09',
		weeklyPlan: {
			until: null,
			overrides: [
				{ weekday: 1, from: '2027-02-08', values: null },
				{ weekday: 2, from: '2027-02-02', values: { ...change.values, service: null, title: 'Abend' } },
			],
		},
	};
	const delta = planDelta(
		[{ ...change, values, effectiveFrom: '2027-02-02' }],
		[row(1), row(2), { ...row(8), assigneeId: 'staff' }, row(9)],
		from,
		zone,
	)!;
	expect(delta.summary.protectedVisits).toEqual([{ id: '8', start: row(8).start, assigneeId: 'staff', title: 'Alt' }]);
	expect(delta.mutations.map((m) => [m.date, m.change.values?.title])).toEqual([
		['2027-02-02', 'Abend'],
		['2027-02-09', 'Abend'],
	]);
	expect(missingWeeklyDates(values, '2027-06-07', '2027-06-13', new Set())).toEqual(['2027-06-08']);
});

it('prevents a stale or foreign draft from overwriting a current treatment plan', () => {
	const current = { ...old, tenantId: 'tenant', partyId: 'client', revision: 1, weeklyPlan: { until: null } };
	const view = { ...change, values: { ...change.values, weeklyPlan: null } };
	expect(matchesSeries([view], [current], 'tenant', 'client')).toBe(true);
	expect(matchesSeries([change], [current], 'tenant', 'client')).toBe(false);
	for (const stored of [
		{ ...current, revision: 2 },
		{ ...current, retired: true },
		{ ...current, tenantId: 'other' },
		{ ...current, partyId: 'other' },
	])
		expect(matchesSeries([view], [stored], 'tenant', 'client')).toBe(false);
	expect(matchesSeries([view], [], 'tenant', 'client')).toBe(false);
	expect(matchesSeries([{ ...view, revision: 0 }], [], 'tenant', 'client')).toBe(true);
	expect(matchesSeries([{ ...change, weekOnly: true }], [current], 'tenant', 'client')).toBe(true);
});

it('keeps the identity and confirmation of a single visit and marks a withdrawn series separately', () => {
	const existing = { ...row(1), status: 'confirmed' };
	const one = { ...change, id: existing.id, single: true, values: { ...change.values, endsOn: from } };
	const edit = planDelta([one], [existing], from, zone)!.mutations[0];
	expect(visitMutationFields(edit, zone)).toMatchObject({
		visitOrigin: existing.visitOrigin,
		revision: 2,
		status: 'confirmed',
		planWithdrawn: false,
		preferredTimes: null,
		start: '2027-02-01T08:00:00.000Z',
		end: '2027-02-01T08:30:00.000Z',
	});
	for (const edit of [
		{ ...change, weekOnly: true },
		{ ...change, weekOnly: false },
	]) {
		const delta = planDelta([{ ...edit, values: null }], [row(1)], from, zone)!;
		const record = visitMutationFields(delta.mutations[0], zone);
		expect(record).toMatchObject({
			status: 'cancelled',
			revision: 2,
			planWithdrawn: !edit.weekOnly,
			visitOrigin: { date: from, revision: edit.weekOnly ? 1 : 2 },
		});
	}
});

it('produces a stable preview token when stores return rows in a different order', () => {
	const rows = [row(2), row(1)];
	expect(planDelta([change], rows, from, zone)?.summary.token).toEqual('1.1|2.1');
	expect(planDelta([change], rows.toReversed(), from, zone)?.summary.token).toEqual('1.1|2.1');
});
