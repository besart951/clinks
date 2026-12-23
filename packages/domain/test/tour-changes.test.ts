import { it, expect } from 'vitest';
import { planDelta, type Occurrence } from '../src/tour-changes.ts';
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
