import { isoWeekday, today } from '@clinks/domain/dates';
import type { CalendarBookingHours } from '#lib/features/booking/calendar-availability.svelte';
import type { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
import { href } from '#lib/navigation';
import type { Workspace } from '#lib/workspace-context.ts';
import type { CalendarModel } from './calendar.svelte';
import type { GridColumn } from './grid-types';

type Hours = Pick<CalendarBookingHours, 'bands'>;
type Staff = Pick<PeopleDirectory, 'people'>;

export function staffColumns(
	model: Pick<CalendarModel, 'anchor' | 'hiddenPeople' | 'on' | 'showOpen'>,
	people: Staff,
	hours: Hours,
	t: Workspace['t'],
): GridColumn[] {
	const date = model.anchor;
	const staff = people.people.filter((person) => !model.hiddenPeople.includes(person.id));
	const open: GridColumn = {
		key: 'open',
		label: t('ui.ws.calendar.open'),
		date,
		assigneeId: null,
		appointments: model.on(date, null),
	};
	return [
		...staff.map((person) => ({
			key: person.id,
			label: person.name,
			href: href(`/team/${person.id}?from=${encodeURIComponent('/calendar?view=team')}`),
			sublabel: person.jobTitle,
			date,
			assigneeId: person.id,
			bands: hours.bands(date, person.id),
			appointments: model.on(date, person.id),
		})),
		...(model.showOpen ? [open] : []),
	];
}

export function dayColumns(
	model: Pick<CalendarModel, 'period' | 'on'>,
	hours: Hours,
	workspace: Pick<Workspace, 't'> & { i18n: Pick<Workspace['i18n'], 'format'> },
): GridColumn[] {
	const { period } = model;
	const { i18n } = workspace;
	const week = period.unit === 'week';
	const current = today();
	return period.shownDays.map((day) => ({
		key: day,
		label: i18n.format(day, { weekday: 'short', day: 'numeric' }),
		hide:
			week && period.shownDays.length > 1
				? {
						label: workspace.t('ui.ws.calendar.hide_day', { day: i18n.format(day, { weekday: 'short' }) }),
						run: () => period.hideWeekday(isoWeekday(day)),
					}
				: undefined,
		sublabel: period.unit === 'day' ? i18n.format(day, { month: 'long', year: 'numeric' }) : undefined,
		day: week
			? { weekday: i18n.format(day, { weekday: 'short' }).replace('.', ''), number: Number(day.slice(8)) }
			: undefined,
		date: day,
		appointments: model.on(day),
		bands: hours.bands(day),
		highlight: day === current,
	}));
}
