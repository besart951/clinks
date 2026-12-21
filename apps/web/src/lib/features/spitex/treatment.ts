import type { PlanChange, Treatment } from '@clinks/contracts/tour';
import { newId } from '@clinks/domain/ids';
import { spitexServices, type Appointment } from '@clinks/domain/appointments';
import type { VisitNeed } from '@clinks/domain/care';
import { visitNeedDays } from '@clinks/domain/visit-needs';
import { isoWeekday, minutesBetween, addDays } from '@clinks/domain/dates';
import { calendarDateIn } from '@clinks/domain/spitex-release';
import { selectable } from '@clinks/domain/tour-slots';

export type TreatmentScope = 'one' | 'week' | 'future';
export type TreatmentRow = Omit<PlanChange, 'values'> & {
	values: Treatment;
	removed: boolean;
	occurrence?: Pick<Appointment, 'id' | 'revision'>;
	scope?: TreatmentScope;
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
					endsOn: addDays(from, 27),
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
		if (
			v.seriesId &&
			needs.some((n) => n.id === v.seriesId && !n.retired && n.endsOn >= from && visitNeedDays(n).includes(from))
		)
			continue;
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
		if (n.retired || n.endsOn < from) continue;
		const first = visitNeedDays(n).find((d) => d >= from);
		if (!first) continue;
		const occurrence = day?.find((v) => v.seriesId === n.id);
		if (day && (!occurrence || !visitNeedDays(n).includes(from))) continue;
		rows.push({
			id: n.id,
			occurrence,
			scope: occurrence ? 'one' : undefined,
			revision: n.revision,
			single: false,
			removed: false,
			values: {
				title: occurrence?.title ?? n.title,
				notes: occurrence?.notes ?? n.notes,
				service: occurrence ? (spitexServices.find((s) => s === occurrence.service) ?? null) : (n.service ?? null),
				startsOn: n.startsOn >= from ? n.startsOn : n.intervalDays || (n.intervalWeeks ?? 1) > 1 ? first : from,
				endsOn: n.endsOn,
				weekdays: [...n.weekdays],
				intervalDays: n.intervalDays ?? null,
				intervalWeeks: n.intervalDays ? null : (n.intervalWeeks ?? 1),
				startTime: occurrence
					? new Intl.DateTimeFormat('en-GB', {
							timeZone: zone,
							hour: '2-digit',
							minute: '2-digit',
							hourCycle: 'h23',
						}).format(new Date(occurrence.start))
					: n.startTime,
				durationOnly: !!(occurrence ?? n).durationOnly,
				durationMinutes: occurrence ? minutesBetween(occurrence.start, occurrence.end) : n.durationMinutes,
				arrivalWindow: (occurrence ?? n).arrivalWindow ? { ...(occurrence ?? n).arrivalWindow! } : null,
			},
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
						startsOn: date,
						endsOn: date,
						intervalDays: 1,
						intervalWeeks: null,
						weekdays: [],
					},
		};
	}
	return { id, revision, single, weekOnly: scope === 'week', values: removed ? null : values };
}
