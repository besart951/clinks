import type { PlanChange, Treatment } from '@clinks/contracts/tour';
import { newId } from '@clinks/domain/ids';
import { spitexServices, type Appointment } from '@clinks/domain/appointments';
import type { VisitNeed } from '@clinks/domain/care';
import { activeWeekdays, projectedEnd, scheduledOn, weekdayOverride, visitNeedDays } from '@clinks/domain/visit-needs';
import { isoWeekday, minutesBetween, addDays, startOfWeek } from '@clinks/domain/dates';
import { calendarDateIn } from '@clinks/domain/spitex-release';
import { selectable } from '@clinks/domain/tour-slots';

export type TreatmentScope = 'one' | 'week' | 'weekday' | 'future';
export type TreatmentRow = Omit<PlanChange, 'values'> & {
	values: Treatment;
	removed: boolean;
	occurrence?: Pick<Appointment, 'id' | 'revision'>;
	scope?: TreatmentScope;
	explicitScope?: boolean;
};
export function newTreatment(from: string, copy?: Treatment): TreatmentRow {
	return {
		id: newId(),
		revision: 0,
		single: false,
		removed: false,
		values: copy
			? structuredClone(copy)
			: {
					title: '',
					notes: '',
					service: null,
					startsOn: from,
					endsOn: projectedEnd(from, null),
					weeklyPlan: { until: null },
					intervalWeeks: 1,
					intervalDays: null,
					weekdays: [isoWeekday(from)],
					startTime: '12:00',
					durationOnly: true,
					durationMinutes: 30,
					arrivalWindow: null,
				},
	};
}
export function treatmentRows(from: string, needs: VisitNeed[], visits: Appointment[] | undefined, zone: string) {
	const rows: TreatmentRow[] = [];
	const day = visits?.filter((v) => calendarDateIn(v.start, zone) === from && selectable(v));
	for (const v of day ?? []) {
		if (v.seriesId && needs.some((n) => n.id === v.seriesId && !n.retired && scheduledOn(n, from))) continue;
		const startTime = new Intl.DateTimeFormat('en-GB', {
			timeZone: zone,
			hourCycle: 'h23',
			hour: '2-digit',
			minute: '2-digit',
		}).format(new Date(v.start));
		rows.push({
			id: v.id,
			revision: v.revision,
			single: true,
			removed: false,
			values: {
				title: v.title,
				notes: v.notes,
				service: spitexServices.find((s) => s === v.service) ?? null,
				startsOn: from,
				endsOn: from,
				intervalDays: 1,
				weekdays: [],
				intervalWeeks: null,
				startTime,
				durationOnly: !!v.durationOnly,
				durationMinutes: minutesBetween(v.start, v.end),
				arrivalWindow: v.arrivalWindow ? { ...v.arrivalWindow } : null,
			},
		});
	}
	for (const n of needs) {
		const end = n.weeklyPlan ? n.weeklyPlan.until : n.endsOn;
		if (n.retired || (end && end < from) || (day && !scheduledOn(n, from))) continue;
		const first = day
			? from
			: n.weeklyPlan
				? n.startsOn > from
					? n.startsOn
					: from
				: visitNeedDays(n).find((d) => d >= from);
		if (!first) continue;
		const occurrence = day?.find((v) => v.seriesId === n.id);
		const values = patternValues(n, first);
		// An explicit whole-series edit replaces weekday-specific defaults. Keep previously
		// stopped weekdays off unless the user selects them again.
		if (values.weeklyPlan) {
			values.weekdays = activeWeekdays(n, first);
			values.weeklyPlan = { until: values.weeklyPlan.until };
		}
		const details = weekdayOverride(n, first)?.values;
		if (details) Object.assign(values, details);
		if (occurrence) {
			Object.assign(values, {
				title: occurrence.title,
				notes: occurrence.notes,
				service: spitexServices.find((s) => s === occurrence.service) ?? null,
				durationOnly: !!occurrence.durationOnly,
				durationMinutes: minutesBetween(occurrence.start, occurrence.end),
				startTime: new Intl.DateTimeFormat('en-GB', {
					timeZone: zone,
					hour: '2-digit',
					minute: '2-digit',
					hourCycle: 'h23',
				}).format(new Date(occurrence.start)),
				arrivalWindow: occurrence.arrivalWindow ? { ...occurrence.arrivalWindow } : null,
			});
		}
		rows.push({
			id: n.id,
			occurrence,
			scope: occurrence ? 'one' : day && !n.intervalDays && values.weekdays.length > 1 ? 'weekday' : 'future',
			revision: n.revision,
			single: false,
			removed: false,
			values,
		});
	}
	// Match the card order when the database returns flexible visits in a different order.
	if (day)
		rows.sort(
			(a, b) =>
				Number(!!a.values.durationOnly) - Number(!!b.values.durationOnly) ||
				(a.values.durationOnly ? a.id.localeCompare(b.id) : a.values.startTime.localeCompare(b.values.startTime)),
		);
	return rows;
}

export function treatmentChange(row: TreatmentRow, date: string): PlanChange {
	const { values, removed, occurrence, scope, id, revision, single } = row;
	if (occurrence && scope === 'one') {
		return {
			id: occurrence.id,
			revision: occurrence.revision,
			single: true,
			values: removed
				? null
				: {
						...values,
						weeklyPlan: null,
						startsOn: date,
						endsOn: date,
						intervalDays: 1,
						intervalWeeks: null,
						weekdays: [],
					},
		};
	}
	return {
		id,
		revision,
		single,
		weekOnly: scope === 'week',
		values: removed ? null : normalized(values, scope === 'week'),
	};
}

function patternValues(n: VisitNeed, from: string): Treatment {
	const startsOn = n.startsOn > from ? n.startsOn : from;
	return {
		title: n.title,
		notes: n.notes,
		service: n.service ?? null,
		startsOn,
		endsOn: n.weeklyPlan ? projectedEnd(startsOn, n.weeklyPlan.until) : n.endsOn,
		weeklyPlan: n.weeklyPlan ? { ...n.weeklyPlan } : null,
		weekdays: [...n.weekdays],
		intervalDays: n.intervalDays ?? null,
		intervalWeeks: n.intervalDays ? null : (n.intervalWeeks ?? 1),
		startTime: n.startTime,
		durationOnly: !!n.durationOnly,
		durationMinutes: n.durationMinutes,
		arrivalWindow: n.arrivalWindow ? { ...n.arrivalWindow } : null,
	};
}

export function normalized(values: Treatment, bounded = false): Treatment {
	const weeklyPlan = bounded ? null : values.weeklyPlan;
	return {
		...values,
		weeklyPlan,
		endsOn: weeklyPlan && values.startsOn ? projectedEnd(values.startsOn, weeklyPlan.until) : values.endsOn,
	};
}

export function nextMatchingDate(selected: string, today: string) {
	return selected >= today ? selected : addDays(today, (isoWeekday(selected) - isoWeekday(today) + 7) % 7);
}

export type DraftDay = { date: string; effective: string; rows: TreatmentRow[]; original: Record<string, string> };
export function draftWeek(
	anchor: string,
	today: string,
	needs: VisitNeed[],
	visits: Appointment[] | undefined,
	zone: string,
) {
	return Array.from({ length: visits ? 7 : 1 }, (_, i) => {
		const date = visits ? addDays(startOfWeek(anchor), i) : anchor;
		const effective = nextMatchingDate(date, today);
		const rows = treatmentRows(effective, needs, visits, zone);
		return { date, effective, rows, original: Object.fromEntries(rows.map((r) => [r.id, JSON.stringify(r.values)])) };
	});
}

export function changed(day: DraftDay, row: TreatmentRow) {
	return row.removed || !row.revision || day.original[row.id] !== JSON.stringify(row.values);
}

export function draftChanges(days: DraftDay[], needs: VisitNeed[]) {
	const changes: PlanChange[] = [];
	const edited = new Map<string, Treatment>();
	for (const day of [...days].sort((a, b) => a.effective.localeCompare(b.effective))) {
		for (const row of day.rows) {
			if (!changed(day, row)) continue;
			if (row.scope !== 'weekday') {
				const change = treatmentChange(row, day.effective);
				change.effectiveFrom = !row.revision && change.values ? change.values.startsOn : day.effective;
				changes.push(change);
				continue;
			}
			// Merge independent weekday edits into a single version-checked write for this series.
			const need = needs.find((n) => n.id === row.id)!;
			let base = edited.get(row.id);
			if (!base) {
				base = patternValues(need, day.effective);
				base.weeklyPlan ??= { until: need.endsOn };
				changes.push({ id: row.id, revision: row.revision, single: false, effectiveFrom: day.effective, values: base });
				edited.set(row.id, base);
			}
			const { title, notes, service, durationOnly, startTime, durationMinutes, arrivalWindow } = row.values;
			const weekday = isoWeekday(day.effective);
			const plan = base.weeklyPlan!;
			plan.overrides = [
				...(plan.overrides ?? []).filter((o) => o.weekday !== weekday || o.from < day.effective),
				{
					weekday,
					from: day.effective,
					values: row.removed
						? null
						: { title, notes, service, durationOnly, startTime, durationMinutes, arrivalWindow },
				},
			];
		}
	}
	for (const change of changes) {
		// Removing every remaining weekday in one draft ends the series.
		if (edited.has(change.id) && change.values && !activeWeekdays(change.values, change.values.endsOn).length)
			change.values = null;
	}
	return changes;
}

export function visibleRows(days: DraftDay[], day: DraftDay) {
	const extra = days.flatMap((d) =>
		d === day
			? []
			: d.rows.filter(
					(row) => !row.revision && row.values.startsOn && scheduledOn(normalized(row.values), day.effective),
				),
	);
	return [...extra, ...day.rows];
}

export function totalsByDay(days: DraftDay[], visits: Appointment[], zone: string) {
	return days.map((day) => {
		const booked = visits.filter((v) => calendarDateIn(v.start, zone) === day.date && v.status !== 'cancelled');
		const durations = booked
			.filter((v) => day.date !== day.effective || !selectable(v))
			.map((v) => minutesBetween(v.start, v.end));
		for (const row of visibleRows(days, day)) {
			if (row.removed || !row.values.startsOn) continue;
			if (
				row.revision &&
				(day.date !== day.effective || (!row.single && booked.some((v) => !selectable(v) && v.seriesId === row.id)))
			)
				continue;
			if (row.single || row.scope === 'one' || scheduledOn(normalized(row.values), day.effective))
				durations.push(row.values.durationMinutes || 0);
		}
		return { count: durations.length, minutes: durations.reduce((a, b) => a + b, 0) };
	});
}
