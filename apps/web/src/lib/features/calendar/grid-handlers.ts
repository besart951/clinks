import { atTime, minutesToTime } from '@clinks/domain/dates';
import type { Appointment } from '@clinks/domain/appointments';
import { personBadge } from '@clinks/ui/kit/avatar';
import type { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
import type { Workspace } from '#lib/workspace-context.ts';
import { headingOf } from './appointment-heading';
import type { CalendarModel } from './calendar.svelte';
import type { GridHandlers } from './grid-types';

interface GridContext {
	model: Pick<CalendarModel, 'move' | 'retime' | 'contactName'>;
	people: Pick<PeopleDirectory, 'get'>;
	open: GridHandlers['open'];
	create: GridHandlers['create'];
	t: Workspace['t'];
}

export function appointmentHandlers({ model, people, open, create, t }: GridContext): GridHandlers {
	const heading = (visit: Appointment) => headingOf({ t }, visit, model.contactName(visit));
	return {
		label: (visit) => heading(visit).name,
		detail: (visit) => heading(visit).detail,
		open,
		create,
		drop: (appointment, date, minutes, assigneeId) =>
			model.move(
				appointment,
				new Date(atTime(date, minutesToTime(minutes))),
				assigneeId === undefined ? appointment.assigneeId : assigneeId,
			),
		resize: (appointment, times) => model.retime(appointment, times),
		// The person's colour, as in the design; open appointments are orange and say «Offen».
		color: (appointment) =>
			appointment.assigneeId === null
				? 'var(--label-orange)'
				: (people.get(appointment.assigneeId)?.avatarColor ?? 'var(--label-gray)'),
		assignee: (appointment) => people.get(appointment.assigneeId)?.name ?? null,
		short: (appointment) => {
			if (appointment.assigneeId === null) return t('ui.ws.calendar.open_short');
			const name = people.get(appointment.assigneeId)?.name;
			return name ? personBadge(name).initials : null;
		},
	};
}
