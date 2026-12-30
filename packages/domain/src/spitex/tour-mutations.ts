import type { VisitNeed } from './care.ts';
import { weekdayOverride } from './visit-needs.ts';
import { zonedDays } from '../shared/zoned-day.ts';
import { timeToMinutes } from '../shared/dates.ts';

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

export type PreviousPeriod = Pick<VisitNeed, 'startsOn' | 'endsOn' | 'weekdays' | 'intervalDays' | 'intervalWeeks'> & {
	id: string;
};

type TreatmentChange = Change & { values: Pattern };
export type VisitMutation =
	| { change: Change; date: string; existing: Occurrence; remove: true }
	| { change: TreatmentChange; date: string; existing?: Occurrence; remove: false };

/** An individual edit or a weekly exception keeps the original occurrence's identity. */
export function visitMutationFields({ existing, change, date, remove }: VisitMutation, zone: string) {
	const revision = (existing?.revision ?? 0) + 1;
	const visitOrigin = change.single || change.weekOnly ? (existing?.visitOrigin ?? null) : { date, revision };
	if (remove)
		return { revision, visitOrigin, status: 'cancelled' as const, planWithdrawn: !change.single && !change.weekOnly };
	const p = change.values;
	return {
		...visitTimes(p, date, zone),
		title: p.title,
		notes: p.notes,
		service: p.service ?? null,
		arrivalWindow: p.arrivalWindow,
		preferredTimes: null,
		durationOnly: !!p.durationOnly,
		revision,
		visitOrigin,
		status: change.single && existing?.status === 'confirmed' ? ('confirmed' as const) : ('planned' as const),
		planWithdrawn: false,
	};
}

export function treatmentOn(change: Change, date: string): TreatmentChange | null {
	const values = change.values;
	if (!values) return null;
	const override = weekdayOverride(values, date)?.values;
	return { ...change, values: override ? { ...values, ...override } : values };
}

export function sameTreatment(row: Occurrence, treatment: Pattern, date: string, zone: string) {
	const { start, end } = visitTimes(treatment, date, zone);
	return (
		!row.planWithdrawn &&
		Date.parse(row.start) === Date.parse(start) &&
		Date.parse(row.end) === Date.parse(end) &&
		!!row.durationOnly === !!treatment.durationOnly &&
		row.title === treatment.title &&
		row.notes === treatment.notes &&
		row.service === (treatment.service ?? null) &&
		row.arrivalWindow?.from === treatment.arrivalWindow?.from &&
		row.arrivalWindow?.to === treatment.arrivalWindow?.to
	);
}
