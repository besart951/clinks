import type { VisitNeed } from './care.ts';
import { visitNeedDays } from './visit-needs.ts';
import { zonedDays } from './zoned-day.ts';
import { timeToMinutes, startOfWeek } from './dates.ts';
import { calendarDatesIn } from './spitex-release.ts';

type Pattern = Pick<
	VisitNeed,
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
export type Change = { id: string; revision: number; single: boolean; weekOnly?: boolean; values: Pattern | null };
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
	from: string,
	zone: string,
	previous: PreviousPeriod[] = [],
) {
	const localDate = calendarDatesIn(zone);
	const mutations: { change: Change; date: string; existing?: Occurrence; remove: boolean }[] = [];
	const summary = { created: 0, updated: 0, removed: 0, protected: 0, token: '' };
	const versions: string[] = [];
	for (const change of changes) {
		const p = change.values;
		const wanted = new Set(p && !change.weekOnly ? visitNeedDays(p) : []);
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
			const include = change.weekOnly ? !!p : wanted.delete(next);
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
				continue;
			}
			if (!include) {
				if (row.planWithdrawn) continue;
				mutations.push({ change, date, existing: row, remove: true });
				summary.removed++;
				continue;
			}
			if (!p) continue;
			const { start, end } = visitTimes(p, next, zone);
			if (
				!row.planWithdrawn &&
				Date.parse(row.start) === Date.parse(start) &&
				Date.parse(row.end) === Date.parse(end) &&
				!!row.durationOnly === !!p.durationOnly &&
				row.title === p.title &&
				row.notes === p.notes &&
				row.service === (p.service ?? null) &&
				row.arrivalWindow?.from === p.arrivalWindow?.from &&
				row.arrivalWindow?.to === p.arrivalWindow?.to
			)
				continue;
			mutations.push({ change, date: next, existing: row, remove: false });
			if (row.planWithdrawn) summary.created++;
			else summary.updated++;
		}
		for (const date of uncertain) wanted.delete(date);
		for (const date of wanted) {
			mutations.push({ change, date, remove: false });
			summary.created++;
		}
	}
	summary.token = versions.sort().join('|');
	return { mutations, summary };
}
