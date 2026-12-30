import { describe, expect, it } from 'vitest';
import {
	visitPreview,
	proposedVisit,
	reviewVisitRule,
	type RuleAction,
	confirmedVisits,
	matchesVisitDate,
	updateRules,
	rulesOn,
	visitTimesOn,
	type DayEdit,
	type Assignment,
} from '../src/spitex/visit-rules.ts';
const tue = '2032-01-06';
const edit: DayEdit = {
	kind: 'edit',
	from: tue,
	days: [2],
	title: 'Morgen',
	startTime: '09:15',
	durationMinutes: 30,
	arrivalWindow: { from: '08:00', to: '10:00' },
	service: null,
};
const assign: Assignment = { kind: 'assign', from: tue, userId: 'a', unit: 'weeks', interval: 2, until: null };
describe('visit rules', () => {
	it('keeps only the chosen weekdays on a changed plan', () => {
		const previous = updateRules(null, { ...edit, days: [1, 2, 4], startTime: '08:00' }, '');
		const rules = updateRules(previous, edit, '');
		expect(rulesOn(rules, '2032-01-08').edit?.startTime).toBe('08:00');
		expect(rulesOn(rules, '2032-01-13').edit?.startTime).toBe('09:15');
		expect(rulesOn(rules, '2032-01-07').edit).toBeUndefined();
	});
	it('keeps wall time and elapsed duration across clock changes', () => {
		expect(visitTimesOn(edit, tue, 'Europe/Zurich').start).toBe('2032-01-06T08:15:00.000Z');
		expect(visitTimesOn(edit, '2032-07-06', 'Europe/Zurich').end).toBe('2032-07-06T07:45:00.000Z');
	});
	it('matches calendar intervals from the anchor and stops inclusively or on revocation', () => {
		expect(matchesVisitDate(assign, '2032-01-13')).toBe(false);
		expect(matchesVisitDate(assign, '2032-01-20')).toBe(true);
		const daily = { ...assign, unit: 'days' as const, until: '2032-01-08' };
		expect(matchesVisitDate(daily, '2032-01-08')).toBe(true);
		expect(matchesVisitDate(daily, '2032-01-10')).toBe(false);
		const rules = updateRules(null, assign, 'rule');
		expect(rulesOn(updateRules(rules, { kind: 'revoke', ruleId: 'rule' }, ''), tue).assignment).toBeUndefined();
	});
	it('repeats on several weekdays in every second week, counted from the week of the start', () => {
		const rule: Assignment = { ...assign, from: '2032-01-07', days: [1, 3, 5] };
		const met = ['2032-01-05', '2032-01-07', '2032-01-09', '2032-01-12', '2032-01-14', '2032-01-19', '2032-01-21'];
		// Monday the 5th lies in the first week but before the start; the week of the 12th is skipped.
		expect(met.filter((date) => matchesVisitDate(rule, date))).toEqual([
			'2032-01-07',
			'2032-01-09',
			'2032-01-19',
			'2032-01-21',
		]);
	});
	it('replaces a rule with the same rhythm and keeps one for other weekdays', () => {
		const tuesdays = updateRules(null, assign, 'first');
		const same = updateRules(tuesdays, { ...assign, days: [2], userId: 'b' }, 'second');
		expect(same.assignments.map((rule) => rule.id)).toEqual(['second']);
		const more = updateRules(same, { ...assign, days: [4], userId: 'c' }, 'third');
		expect(more.assignments.map((rule) => rule.id)).toEqual(['second', 'third']);
		expect(rulesOn(more, '2032-01-08').assignment?.userId).toBe('c');
		expect(rulesOn(more, '2032-01-06').assignment?.userId).toBe('b');
	});
	it('protects manual moves, assignments, legacy visits, stale revisions and completed visits', () => {
		const row = {
			id: 'a',
			start: tue,
			revision: 1,
			visitOrigin: { date: tue, revision: 1 },
			assigneeId: null,
			status: 'planned',
			billedInvoiceId: null,
		};
		const flexible = { ...row, durationOnly: true };
		expect(visitPreview([flexible], assign, (s) => s, tue)).toEqual([]);
		expect(visitPreview([flexible], edit, (s) => s, tue)).toHaveLength(1);
		const items = visitPreview(
			[
				row,
				{ ...row, id: 'b', start: '2032-01-07', revision: 2 },
				{ ...row, id: 'c', visitOrigin: null },
				{ ...row, id: 'd', assigneeId: 'x' },
				{ ...row, id: 'e', status: 'done' },
				{ ...row, id: 'f', billedInvoiceId: 'i' },
				{ ...row, id: 'g', status: 'cancelled' },
				{ ...row, id: 'h', reserveState: 'open' },
			],
			edit,
			(s) => s,
			tue,
		);
		expect(items.map((i) => i.review)).toEqual([false, true, true, true]);
		const choices = items.map(({ row }) => ({ id: row.id, revision: row.revision, include: row.id === 'b' }));
		expect(confirmedVisits(items, choices)?.map((i) => i.row.id)).toEqual(['b']);
		choices[0].include = true;
		expect(confirmedVisits(items, choices)?.map((i) => i.row.id)).toEqual(['a', 'b']);
		choices[1].revision = 1;
		expect(confirmedVisits(items, choices)).toBeNull();
	});
});

describe('applying series rules', () => {
	const row = { start: '2032-01-06T07:00:00.000Z', end: '2032-01-06T08:00:00.000Z', revision: 4, assigneeId: null };
	it('preserves assigned visits and exposes conflicts on unassigned ones', () => {
		const request = proposedVisit(row, tue, 'Europe/Zurich', edit, assign);
		expect(request.wanted).toBe('a');
		expect(request.resolve(null)).toMatchObject({
			revision: 5,
			assigneeId: null,
			visitOrigin: { date: tue, revision: 5, conflict: true },
			durationOnly: false,
			preferredTimes: null,
		});
		expect(request.resolve('b')?.assigneeId).toBeNull();
		expect(request.resolve('a')).toMatchObject({
			assigneeId: 'a',
			preferredTimes: { start: request.start, end: request.end },
			visitOrigin: { conflict: false },
		});
		expect(proposedVisit({ ...row, assigneeId: 'b' }, tue, 'Europe/Zurich', edit, assign).resolve(null)).toBeNull();
		expect(proposedVisit({ ...row, assigneeId: 'b' }, tue, 'Europe/Zurich', edit).resolve(null)).toBeNull();
	});
	it('rejects outdated series revisions, past edits and unknown withdrawals', () => {
		const need = { revision: 4, visitRules: updateRules(null, assign, 'existing') };
		const review = (action: RuleAction, revision = 4) =>
			reviewVisitRule(need, { revision, action, visits: [] }, [], (day) => day, tue);
		expect(review(edit, 3)).toEqual({ error: 'conflict' });
		expect(review({ ...edit, from: '2032-01-05' })).toEqual({ error: 'past' });
		expect(review({ kind: 'revoke', ruleId: 'missing' })).toEqual({ error: 'conflict' });
		expect(review({ kind: 'revoke', ruleId: 'existing' })).toEqual({ selected: [] });
	});
});
