import type { ArrivalWindow, SpitexService } from './appointments.ts';
import { daysBetween, isoWeekday, timeToMinutes } from './dates.ts';
import { zonedDays } from './zoned-day.ts';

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
	until: string | null;
};
export type RuleAction = DayEdit | Assignment | { kind: 'revoke'; ruleId: string };
export type VisitRules = { days: DayEdit[]; assignments: (Assignment & { id: string })[] };

export function matchesVisitDate(rule: DayEdit | Assignment, date: string) {
	if (date < rule.from) return false;
	if (rule.kind === 'edit') return rule.days.includes(isoWeekday(date));
	if (rule.until && date > rule.until) return false;
	return daysBetween(rule.from, date) % (rule.interval * (rule.unit === 'weeks' ? 7 : 1)) === 0;
}

export function updateRules(previous: VisitRules | null | undefined, action: RuleAction, id: string): VisitRules {
	const { days, assignments } = previous ?? { days: [], assignments: [] };
	if (action.kind === 'revoke') return { days, assignments: assignments.filter((row) => row.id !== action.ruleId) };
	if (action.kind === 'assign')
		return {
			days,
			assignments: [
				...assignments.filter(
					(row) => !(row.from === action.from && row.interval === action.interval && row.unit === action.unit),
				),
				{ ...action, id },
			],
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
