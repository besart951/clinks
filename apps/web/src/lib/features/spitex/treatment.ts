import type { PlanChange, Treatment } from '@clinks/contracts/tour';
import { newId } from '@clinks/domain/ids';
import { type Appointment } from '@clinks/domain/appointments';
import type { VisitNeed } from '@clinks/domain/care';
import { projectedEnd } from '@clinks/domain/visit-needs';
import { isoWeekday } from '@clinks/domain/dates';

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
export function patternValues(n: VisitNeed, from: string): Treatment {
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

export type DraftDay = { date: string; effective: string; rows: TreatmentRow[]; original: Record<string, string> };
export function changed(day: DraftDay, row: TreatmentRow) {
	return row.removed || !row.revision || day.original[row.id] !== JSON.stringify(row.values);
}
