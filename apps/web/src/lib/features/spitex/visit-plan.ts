import { addDays, daysBetween, isoWeekday } from '@clinks/domain/dates';
import { visitTimes } from '@clinks/domain/tour-changes';
import { nextVisitNeedStart } from '@clinks/domain/visit-needs';
import type { Appointment } from '@clinks/domain/appointments';
import type { VisitNeed } from '@clinks/domain/care';
import type { CalendarDate } from '@clinks/domain/records';
import type { Workspace } from '../../workspace.svelte';

export function visitFrequency(workspace: Pick<Workspace, 't'>, unit: 'days' | 'weeks', count: number) {
	if (count === 1) return workspace.t(unit === 'days' ? 'ui.ws.spitex.daily' : 'ui.ws.spitex.weekly');
	return workspace.t(unit === 'days' ? 'ui.ws.spitex.every_days' : 'ui.ws.spitex.every_weeks', { count });
}

export function visitIntervalUnits(workspace: Pick<Workspace, 't'>, count: number) {
	return [
		{ value: 'days', label: workspace.t(count === 1 ? 'ui.ws.calendar.view_day' : 'ui.ws.spitex.unit_days') },
		{ value: 'weeks', label: workspace.t(count === 1 ? 'ui.ws.calendar.view_week' : 'ui.ws.spitex.unit_weeks') },
	];
}

export function visitPlan(need: VisitNeed | null, today: CalendarDate) {
	const startsOn = need ? nextVisitNeedStart(need, today) : today;
	return {
		title: need?.title ?? '',
		notes: need?.notes ?? '',
		startsOn,
		repeat: !!need,
		weekly: need?.intervalDays == null,
		interval: need?.intervalDays ?? need?.intervalWeeks ?? 1,
		weekdays: need?.weekdays.length ? [...need.weekdays] : null,
		// Until an end date is chosen, keep the proposed duration when changing the start.
		span: need ? Math.max(6, daysBetween(need.startsOn, need.endsOn)) : 27,
		endsOn: null as CalendarDate | null,
		startTime: need?.startTime ?? '09:00',
		durationMinutes: need?.durationMinutes ?? 30,
		from: need?.arrivalWindow?.from ?? '',
		to: need?.arrivalWindow?.to ?? '',
	};
}

export function visitPeriod(draft: ReturnType<typeof visitPlan>) {
	const { startsOn, weekly, interval } = draft;
	return {
		startsOn,
		endsOn: draft.endsOn ?? (startsOn ? addDays(startsOn, draft.span) : ''),
		weekdays: weekly ? (draft.weekdays ?? (startsOn ? [isoWeekday(startsOn)] : [])) : [],
		intervalDays: weekly ? null : (interval ?? 0),
		intervalWeeks: weekly ? (interval ?? 0) : null,
	};
}

export function visitClock(timeZone: string) {
	return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

type VisitDetails = Pick<
	VisitNeed,
	'title' | 'notes' | 'partyId' | 'durationOnly' | 'durationMinutes' | 'startTime' | 'arrivalWindow'
>;

export function openVisit(
	details: VisitDetails,
	date: CalendarDate,
	seriesId: Appointment['seriesId'],
	timeZone: string,
) {
	return {
		title: details.title,
		kind: 'spitex' as const,
		status: 'planned' as const,
		partyId: details.partyId,
		seriesId,
		notes: details.notes,
		location: '',
		assigneeId: null,
		...visitTimes(details, date, timeZone),
		arrivalWindow: details.arrivalWindow,
		service: null,
		billedInvoiceId: null,
	};
}
