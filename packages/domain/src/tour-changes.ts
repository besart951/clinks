import type { VisitNeed } from './care.ts';
import { scheduledOn, weekdayOverride, visitNeedDays } from './visit-needs.ts';
import { zonedDays } from './zoned-day.ts';
import { timeToMinutes, startOfWeek } from './dates.ts';
import { calendarDatesIn } from './spitex-release.ts';

type Pattern = Pick<
	VisitNeed,
	| 'weeklyPlan'
	| 'title'
	| 'notes'
	| 'startTime'
	| 'durationOnly'
	| 'durationMinutes'
	| 'arrivalWindow'
	| 'weekdays'
	| 'startsOn'
	| 'endsOn'
	| 'intervalDays'
	| 'intervalWeeks'
	| 'service'
>;
export type Change = {
	id: string;
	revision: number;
	single: boolean;
	weekOnly?: boolean;
	effectiveFrom?: string;
	values: Pattern | null;
};
export type Occurrence = {
	id: string;
	revision: number;
	seriesId: string | null;
	start: string;
	end: string;
	status: string;
	assigneeId: string | null;
	reserveState?: string | null;
	billedInvoiceId: string | null;
	durationOnly?: boolean;
	visitOrigin?: { date: string; revision: number } | null;
	planWithdrawn?: boolean;
	title: string;
	notes: string;
	service: string | null;
	arrivalWindow: VisitNeed['arrivalWindow'];
};
export function visitTimes(
	p: Pick<Pattern, 'startTime' | 'durationMinutes' | 'durationOnly'>,
	date: string,
	timeZone: string,
) {
	const start = zonedDays(timeZone)(date).boundary(timeToMinutes(p.durationOnly ? '12:00' : p.startTime), true);
	return { start: new Date(start).toISOString(), end: new Date(start + p.durationMinutes * 60000).toISOString() };
}

type PreviousPeriod = Pick<VisitNeed, 'startsOn' | 'endsOn' | 'weekdays' | 'intervalDays' | 'intervalWeeks'> & {
	id: string;
};
/** Reconcile by the original occurrence, never by the mutable appointment start or title. */
export function planDelta(
	changes: Change[],
	rows: Occurrence[],
	earliest: string,
	zone: string,
	previous: PreviousPeriod[] = [],
) {
	const localDate = calendarDatesIn(zone);
	const mutations: { change: Change; date: string; existing?: Occurrence; remove: boolean }[] = [];
	const protectedVisits: Pick<Occurrence, 'id' | 'start' | 'title' | 'assigneeId'>[] = [];
	const summary = { protectedVisits, created: 0, updated: 0, removed: 0, protected: 0, token: '' };
	const versions: string[] = [];
	for (const change of changes) {
		const from = change.effectiveFrom ?? earliest;
		const p = change.values;
		const forDate = (date: string) => {
			const details = p && weekdayOverride(p, date)?.values;
			return p && details ? { ...change, values: { ...p, ...details } } : change;
		};
		const wanted = new Set(p && !change.weekOnly ? visitNeedDays(p).filter((d) => d >= from && scheduledOn(p, d)) : []);
		const current = rows.filter((r) => (change.single ? r.id === change.id : r.seriesId === change.id));
		if (change.single && (!current.length || current[0].revision !== change.revision)) return null;
		// A shifted legacy row may have no record of its former day. Avoid recreating an
		// old occurrence just because it is no longer at its generated date.
		if (
			change.single &&
			current[0].seriesId &&
			(current[0].planWithdrawn ||
				(p && p.startsOn !== localDate(current[0].start)) ||
				changes.some((c) => !c.single && c.id === current[0].seriesId))
		)
			return null;
		const period = previous.find((n) => n.id === change.id);
		const uncertain =
			period && current.some((r) => !r.visitOrigin?.date && r.revision > 1) ? visitNeedDays(period) : [];
		const movedTo = new Set(
			current
				.filter((r) => r.visitOrigin?.date && r.visitOrigin?.date !== localDate(r.start))
				.map((r) => localDate(r.start)),
		);
		for (const row of current) {
			const actual = localDate(row.start);
			const date = row.visitOrigin?.date ?? actual;
			if (change.weekOnly && (date < from || startOfWeek(date) !== startOfWeek(from) || row.planWithdrawn)) continue;
			if (date < from && actual < from) {
				if (change.single) return null;
				continue;
			}
			versions.push(row.id + '.' + row.revision);
			const next = change.single && p ? p.startsOn : date;
			const include = change.weekOnly ? !!p : wanted.delete(next) || (!!p?.weeklyPlan && scheduledOn(p, next));
			if (!change.single && row.planWithdrawn && movedTo.has(next)) continue;
			if (
				row.assigneeId ||
				row.reserveState ||
				row.billedInvoiceId ||
				(!row.planWithdrawn && row.status !== 'planned' && !(change.single && row.status === 'confirmed')) ||
				(!change.single && (row.revision !== row.visitOrigin?.revision || date !== actual))
			) {
				if (change.single) return null;
				// A manually shifted visit also occupies its new day.
				wanted.delete(actual);
				summary.protected++;
				if (row.status !== 'cancelled') {
					protectedVisits.push({ id: row.id, start: row.start, title: row.title, assigneeId: row.assigneeId });
				}
				continue;
			}
			if (!include) {
				if (row.planWithdrawn) continue;
				mutations.push({ change, date, existing: row, remove: true });
				summary.removed++;
				continue;
			}
			if (!p) continue;
			const matched = forDate(next);
			const treatment = matched.values!;
			const { start, end } = visitTimes(treatment, next, zone);
			if (
				!row.planWithdrawn &&
				Date.parse(row.start) === Date.parse(start) &&
				Date.parse(row.end) === Date.parse(end) &&
				!!row.durationOnly === !!treatment.durationOnly &&
				row.title === treatment.title &&
				row.notes === treatment.notes &&
				row.service === (treatment.service ?? null) &&
				row.arrivalWindow?.from === treatment.arrivalWindow?.from &&
				row.arrivalWindow?.to === treatment.arrivalWindow?.to
			)
				continue;
			mutations.push({ change: matched, date: next, existing: row, remove: false });
			if (row.planWithdrawn) summary.created++;
			else summary.updated++;
		}
		for (const date of uncertain) wanted.delete(date);
		for (const date of wanted) {
			mutations.push({ change: forDate(date), date, remove: false });
			summary.created++;
		}
	}
	summary.token = versions.sort().join('|');
	return { mutations, summary };
}
