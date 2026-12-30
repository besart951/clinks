import { startOfWeek } from '../shared/dates.ts';
import { scheduledOn, visitNeedDays } from './visit-needs.ts';
import {
	sameTreatment,
	treatmentOn,
	type Change,
	type Occurrence,
	type PreviousPeriod,
	type VisitMutation,
} from './tour-mutations.ts';

type LocalDate = (timestamp: string) => string;
type Visit = { row: Occurrence; actual: string; date: string };

/** A shifted legacy row may have no record of its former day. Do not regenerate it. */
export function validSingleChange(
	change: Change,
	current: Occurrence | undefined,
	series: Set<string>,
	localDate: LocalDate,
) {
	if (!current || current.revision !== change.revision) return false;
	if (!current.seriesId) return true;
	if (current.planWithdrawn || series.has(current.seriesId)) return false;
	return !change.values || change.values.startsOn === localDate(current.start);
}

function protectedVisit({ row, date, actual }: Visit, single: boolean) {
	if (row.assigneeId || row.reserveState || row.billedInvoiceId) return true;
	if (!row.planWithdrawn && row.status !== 'planned' && !(single && row.status === 'confirmed')) return true;
	return !single && (row.revision !== row.visitOrigin?.revision || date !== actual);
}

function desiredDates({ values, weekOnly }: Change, from: string) {
	if (!values || weekOnly) return new Set<string>();
	return new Set(visitNeedDays(values).filter((date) => date >= from && scheduledOn(values, date)));
}

function wantedOn(change: Change, date: string, wanted: Set<string>) {
	if (change.weekOnly) return !!change.values;
	if (wanted.delete(date)) return true;
	return !!change.values?.weeklyPlan && scheduledOn(change.values, date);
}

function inWindow({ date, actual, row }: Visit, from: string, weekOnly?: boolean) {
	if (weekOnly) return date >= from && startOfWeek(date) === startOfWeek(from) && !row.planWithdrawn;
	return date >= from || actual >= from;
}

type PlanContext = { zone: string; localDate: LocalDate; earliest: string };
export type Reconciliation = {
	mutations: VisitMutation[];
	protectedRows: Occurrence[];
	versions: string[];
};

export function reconcile(
	change: Change,
	rows: readonly Occurrence[],
	previous: PreviousPeriod | undefined,
	{ zone, localDate, earliest }: PlanContext,
): Reconciliation | null {
	const from = change.effectiveFrom ?? earliest;
	const wanted = desiredDates(change, from);
	const current = rows.map((row) => {
		const actual = localDate(row.start);
		return { row, actual, date: row.visitOrigin?.date ?? actual };
	});
	const movedTo = new Set(current.filter((v) => v.date !== v.actual).map((v) => v.actual));
	const result: Reconciliation = { mutations: [], protectedRows: [], versions: [] };
	for (const visit of current) {
		const { row, actual, date } = visit;
		if (!inWindow(visit, from, change.weekOnly)) {
			if (change.single) return null;
			continue;
		}
		result.versions.push(row.id + '.' + row.revision);
		const next = change.single && change.values ? change.values.startsOn : date;
		const include = wantedOn(change, next, wanted);
		if (!change.single && row.planWithdrawn && movedTo.has(next)) continue;
		if (protectedVisit(visit, change.single)) {
			if (change.single) return null;
			// A manually shifted visit occupies both its original and its new day.
			wanted.delete(actual);
			result.protectedRows.push(row);
			continue;
		}
		if (!include) {
			if (!row.planWithdrawn) result.mutations.push({ change, date, existing: row, remove: true });
			continue;
		}
		const matched = treatmentOn(change, next);
		if (matched && !sameTreatment(row, matched.values, next, zone))
			result.mutations.push({ change: matched, date: next, existing: row, remove: false });
	}
	if (previous && rows.some((r) => !r.visitOrigin?.date && r.revision > 1)) {
		for (const date of visitNeedDays(previous)) wanted.delete(date);
	}
	for (const date of wanted) {
		const matched = treatmentOn(change, date);
		if (matched) result.mutations.push({ change: matched, date, remove: false });
	}
	return result;
}
