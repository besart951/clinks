import type { PlanChange, Treatment } from '@clinks/contracts/tour';
import type { VisitNeed } from '@clinks/domain/care';
import { isoWeekday } from '@clinks/domain/dates';
import { activeWeekdays } from '@clinks/domain/visit-needs';
import { type DraftDay, type TreatmentRow, changed, normalized, patternValues } from './treatment.ts';

function treatmentChange(row: TreatmentRow, date: string): PlanChange {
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

export function draftChanges(days: DraftDay[], needs: VisitNeed[]) {
	const changes: PlanChange[] = [];
	const edited = new Map<string, Treatment>();
	for (const day of days.toSorted((a, b) => a.effective.localeCompare(b.effective))) {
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
