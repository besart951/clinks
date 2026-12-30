import { spitexServices, type Appointment } from '@clinks/domain/appointments';
import type { VisitNeed } from '@clinks/domain/care';
import { addDays, isoWeekday, minutesBetween, startOfWeek } from '@clinks/domain/dates';
import { selectable } from '@clinks/domain/tour-slots';
import { activeWeekdays, scheduledOn, visitNeedDays, weekdayOverride } from '@clinks/domain/visit-needs';
import { calendarDatesIn } from '@clinks/domain/zoned-day';
import { normalized, patternValues, type DraftDay, type TreatmentRow } from './treatment.ts';

function indexVisits(visits: readonly Appointment[], zone: string) {
	const dayOf = calendarDatesIn(zone);
	return Map.groupBy(visits, (v) => dayOf(v.start));
}

function visitDetails(visit: Appointment, clock: Intl.DateTimeFormat) {
	return {
		title: visit.title,
		notes: visit.notes,
		service: spitexServices.find((s) => s === visit.service) ?? null,
		startTime: clock.format(new Date(visit.start)),
		durationOnly: !!visit.durationOnly,
		durationMinutes: minutesBetween(visit.start, visit.end),
		arrivalWindow: visit.arrivalWindow ? { ...visit.arrivalWindow } : null,
	};
}

function singleVisit(visit: Appointment, from: string, clock: Intl.DateTimeFormat): TreatmentRow {
	return {
		id: visit.id,
		revision: visit.revision,
		single: true,
		removed: false,
		values: {
			...visitDetails(visit, clock),
			startsOn: from,
			endsOn: from,
			intervalDays: 1,
			weekdays: [],
			intervalWeeks: null,
		},
	};
}

function firstDay(need: VisitNeed, from: string, dayView: boolean) {
	const end = need.weeklyPlan ? need.weeklyPlan.until : need.endsOn;
	if (need.retired || (end && end < from)) return;
	if (dayView) return scheduledOn(need, from) ? from : undefined;
	if (need.weeklyPlan) return need.startsOn > from ? need.startsOn : from;
	return visitNeedDays(need).find((date) => date >= from);
}

function seriesValues(need: VisitNeed, first: string, occurrence: Appointment | undefined, clock: Intl.DateTimeFormat) {
	const values = patternValues(need, first);
	// A whole-series edit carries over only weekdays that are still active.
	if (values.weeklyPlan) {
		values.weekdays = activeWeekdays(need, first);
		values.weeklyPlan = { until: values.weeklyPlan.until };
	}
	const override = weekdayOverride(need, first)?.values;
	if (override) Object.assign(values, structuredClone(override));
	if (occurrence) Object.assign(values, visitDetails(occurrence, clock));
	return values;
}

/** An empty day still shows its planned treatments. No day means editing all future series. */
function treatmentRows(
	from: string,
	needs: readonly VisitNeed[],
	visits: Appointment[] | undefined,
	clock: Intl.DateTimeFormat,
) {
	const day = visits?.filter(selectable);
	const bySeries = Map.groupBy(day ?? [], (v) => v.seriesId);
	const series: TreatmentRow[] = [];
	const scheduled = new Set<string>();
	for (const need of needs) {
		const first = firstDay(need, from, day !== undefined);
		if (!first) continue;
		scheduled.add(need.id);
		const occurrence = bySeries.get(need.id)?.[0];
		const values = seriesValues(need, first, occurrence, clock);
		series.push({
			id: need.id,
			occurrence,
			scope: occurrence ? 'one' : day && !need.intervalDays && values.weekdays.length > 1 ? 'weekday' : 'future',
			revision: need.revision,
			single: false,
			removed: false,
			values,
		});
	}
	if (!day) return series;
	const singles = day.filter((v) => !v.seriesId || !scheduled.has(v.seriesId)).map((v) => singleVisit(v, from, clock));
	// Keep flexible visits in the same order as the cards.
	return [...singles, ...series].sort(
		(a, b) =>
			Number(!!a.values.durationOnly) - Number(!!b.values.durationOnly) ||
			(a.values.durationOnly ? a.id.localeCompare(b.id) : a.values.startTime.localeCompare(b.values.startTime)),
	);
}

export function nextMatchingDate(selected: string, today: string) {
	return selected >= today ? selected : addDays(today, (isoWeekday(selected) - isoWeekday(today) + 7) % 7);
}

export function draftWeek(
	anchor: string,
	today: string,
	needs: VisitNeed[],
	visits: Appointment[] | undefined,
	zone: string,
) {
	const byDate = visits ? indexVisits(visits, zone) : undefined;
	const clock = new Intl.DateTimeFormat('en-GB', {
		timeZone: zone,
		hourCycle: 'h23',
		hour: '2-digit',
		minute: '2-digit',
	});
	return Array.from({ length: visits ? 7 : 1 }, (_, i) => {
		const date = visits ? addDays(startOfWeek(anchor), i) : anchor;
		const effective = nextMatchingDate(date, today);
		const rows = treatmentRows(effective, needs, byDate ? (byDate.get(effective) ?? []) : undefined, clock);
		return { date, effective, rows, original: Object.fromEntries(rows.map((r) => [r.id, JSON.stringify(r.values)])) };
	});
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
	const byDate = indexVisits(visits, zone);
	return days.map((day) => {
		const booked = (byDate.get(day.date) ?? []).filter((v) => v.status !== 'cancelled');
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
