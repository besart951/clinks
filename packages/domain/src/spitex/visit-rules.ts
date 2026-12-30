import type { ArrivalWindow, SpitexService } from '../calendar/appointments.ts';
import { daysBetween, isoWeekday, startOfWeek, timeToMinutes } from '../shared/dates.ts';
import { zonedDays } from '../shared/zoned-day.ts';

export interface VisitTimes {
	title: string;
	startTime: string;
	durationMinutes: number;
	service: SpitexService | null;
	arrivalWindow: ArrivalWindow | null;
}
export type DayEdit = VisitTimes & { kind: 'edit'; from: string; days: number[] };
export type Assignment = {
	kind: 'assign';
	from: string;
	userId: string;
	unit: 'days' | 'weeks';
	interval: number;
	/** Weekdays of a weekly rule; without them it repeats on the weekday of `from`. */
	days?: number[];
	until: string | null;
};
export type RuleAction = DayEdit | Assignment | { kind: 'revoke'; ruleId: string };
export type VisitRules = { days: DayEdit[]; assignments: (Assignment & { id: string })[] };

export function matchesVisitDate(rule: DayEdit | Assignment, date: string) {
	if (date < rule.from) return false;
	if (rule.kind === 'edit') return rule.days.includes(isoWeekday(date));
	if (rule.until && date > rule.until) return false;
	if (rule.unit === 'weeks' && rule.days)
		return (
			rule.days.includes(isoWeekday(date)) &&
			(daysBetween(startOfWeek(rule.from), startOfWeek(date)) / 7) % rule.interval === 0
		);
	return daysBetween(rule.from, date) % (rule.interval * (rule.unit === 'weeks' ? 7 : 1)) === 0;
}

/** Two rules with the same rhythm replace each other. */
function sameRhythm(a: Assignment, b: Assignment) {
	const days = (rule: Assignment) => [...(rule.days ?? [isoWeekday(rule.from)])].sort().join();
	return a.from === b.from && a.interval === b.interval && a.unit === b.unit && days(a) === days(b);
}

export function updateRules(previous: VisitRules | null | undefined, action: RuleAction, id: string): VisitRules {
	const { days, assignments } = previous ?? { days: [], assignments: [] };
	if (action.kind === 'revoke') return { days, assignments: assignments.filter((row) => row.id !== action.ruleId) };
	if (action.kind === 'assign')
		return {
			days,
			assignments: [...assignments.filter((row) => !sameRhythm(row, action)), { ...action, id }],
		};
	// Retain earlier effective dates, but a new edit replaces later settings for the selected weekdays.
	const retained = days
		.map((row) =>
			row.from < action.from ? row : { ...row, days: row.days.filter((day) => !action.days.includes(day)) },
		)
		.filter((row) => row.days.length);
	return { days: [...retained, action], assignments };
}

export function rulesOn(rules: VisitRules, date: string) {
	return {
		edit: rules.days.findLast((row) => matchesVisitDate(row, date)),
		assignment: rules.assignments.findLast((row) => matchesVisitDate(row, date)),
	};
}

export function visitTimesOn(edit: VisitTimes, date: string, timeZone: string) {
	const start = zonedDays(timeZone)(date).boundary(timeToMinutes(edit.startTime), false);
	return {
		start: new Date(start).toISOString(),
		end: new Date(start + edit.durationMinutes * 60000).toISOString(),
		title: edit.title,
		service: edit.service,
		arrivalWindow: edit.arrivalWindow,
	};
}

export interface Occurrence {
	id: string;
	revision: number;
	status: string;
	start: string;
	assigneeId: string | null;
	billedInvoiceId: string | null;
	reserveState?: string | null;
	durationOnly?: boolean;
	visitOrigin?: { date: string; revision: number } | null;
}

/** Re-run on locked rows before committing. Unknown and edited origins require explicit inclusion. */
export function visitPreview<T extends Occurrence>(
	rows: T[],
	action: RuleAction,
	dayOf: (timestamp: string) => string,
	today: string,
) {
	if (action.kind === 'revoke') return [];
	return rows
		.flatMap((row) => {
			const date = row.visitOrigin?.date ?? dayOf(row.start);
			if (
				// A recurring rule cannot turn an untimed need into a noon appointment.
				(row.durationOnly && !row.assigneeId && action.kind === 'assign') ||
				row.billedInvoiceId ||
				row.reserveState ||
				row.status === 'done' ||
				row.status === 'cancelled' ||
				date < today ||
				dayOf(row.start) < today ||
				!matchesVisitDate(action, date)
			)
				return [];
			return [
				{
					row,
					date,
					review: !!row.assigneeId || row.status !== 'planned' || row.visitOrigin?.revision !== row.revision,
				},
			];
		})
		.sort((a, b) => a.date.localeCompare(b.date) || a.row.id.localeCompare(b.row.id));
}

export function confirmedVisits<T extends Occurrence>(
	preview: ReturnType<typeof visitPreview<T>>,
	expected: { id: string; revision: number; include: boolean }[],
) {
	if (preview.length !== expected.length) return null;
	const choices = new Map(expected.map((item) => [item.id, item]));
	if (preview.some(({ row }) => choices.get(row.id)?.revision !== row.revision)) return null;
	return preview.filter(({ row }) => choices.get(row.id)?.include);
}

interface RuleRequest {
	revision: number;
	action: RuleAction;
	visits: { id: string; revision: number; include: boolean }[];
}

/** Reconcile the exact preview approved by the planner with the current series and visits. */
export function reviewVisitRule<T extends Occurrence>(
	need: { revision: number; visitRules?: VisitRules | null },
	change: RuleRequest,
	rows: T[],
	dayOf: (timestamp: string) => string,
	today: string,
) {
	const { action } = change;
	if (need.revision !== change.revision) return { error: 'conflict' } as const;
	if (action.kind === 'revoke') {
		if (!need.visitRules?.assignments.some((row) => row.id === action.ruleId)) return { error: 'conflict' } as const;
	} else if (action.from < today) return { error: 'past' } as const;
	const selected = confirmedVisits(visitPreview(rows, action, dayOf, today), change.visits);
	if (!selected) return { error: 'conflict' } as const;
	return { selected };
}

/** An unavailable replacement cannot displace an assignee. A new, open visit still gets its
 * planned time and a visible conflict so a planner can resolve it. */
export function proposedVisit(
	row: Pick<Occurrence, 'start' | 'revision' | 'assigneeId'> & { end: string },
	date: string,
	zone: string,
	edit?: DayEdit,
	assignment?: Assignment,
) {
	const times = edit ? visitTimesOn(edit, date, zone) : null;
	const wanted = assignment?.userId ?? row.assigneeId;
	const revision = row.revision + 1;
	const assigned = row.assigneeId !== null;
	return {
		wanted,
		start: times?.start ?? row.start,
		end: times?.end ?? row.end,
		resolve<T extends string>(available: T | null) {
			const conflict = wanted !== null && available !== wanted;
			if (conflict && assigned) return null;
			const assigneeId = available === wanted ? available : null;
			return {
				times,
				assigneeId,
				revision,
				visitOrigin: { date, revision, conflict },
				...(times
					? { durationOnly: false, preferredTimes: assigneeId ? { start: times.start, end: times.end } : null }
					: {}),
			};
		},
	};
}
