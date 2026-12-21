import type { PlanChange, Treatment } from '@clinks/contracts/tour';
import { newId } from '@clinks/domain/ids';
import { spitexServices, type Appointment } from '@clinks/domain/appointments';
import type { VisitNeed } from '@clinks/domain/care';
import { visitNeedDays } from '@clinks/domain/visit-needs';
import { isoWeekday, minutesBetween, addDays } from '@clinks/domain/dates';
import { calendarDateIn } from '@clinks/domain/spitex-release';
import { selectable } from '@clinks/domain/tour-slots';

export type TreatmentRow = Omit<PlanChange, 'values'> & { values: Treatment; removed: boolean };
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
					startTime: '08:00',
					durationMinutes: 30,
					arrivalWindow: null,
				},
	};
}
export function treatmentRows(from: string, needs: VisitNeed[], visits: Appointment[], zone: string) {
	const rows: TreatmentRow[] = [];
	for (const v of visits) {
		if (calendarDateIn(v.start, zone) !== from || !selectable(v) || v.seriesId) continue;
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
				durationMinutes: minutesBetween(v.start, v.end),
				arrivalWindow: v.arrivalWindow ? { ...v.arrivalWindow } : null,
			},
		});
	}
	for (const n of needs) {
		if (n.retired || n.endsOn < from) continue;
		const first = visitNeedDays(n).find((d) => d >= from);
		if (!first) continue;
		rows.push({
			id: n.id,
			revision: n.revision,
			single: false,
			removed: false,
			values: {
				title: n.title,
				notes: n.notes,
				service: n.service ?? null,
				startsOn: n.startsOn >= from ? n.startsOn : n.intervalDays || (n.intervalWeeks ?? 1) > 1 ? first : from,
				endsOn: n.endsOn,
				weekdays: [...n.weekdays],
				intervalDays: n.intervalDays ?? null,
				intervalWeeks: n.intervalDays ? null : (n.intervalWeeks ?? 1),
				startTime: n.startTime,
				durationMinutes: n.durationMinutes,
				arrivalWindow: n.arrivalWindow ? { ...n.arrivalWindow } : null,
			},
		});
	}
	return rows;
}
