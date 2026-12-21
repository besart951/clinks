import { findPlacement, nearestVisit, selectable, type Placement } from '@clinks/domain/tour-slots';
import { calendarDateIn } from '@clinks/domain/spitex-release';
import { zonedDays } from '@clinks/domain/zoned-day';
import { atTime, minutesOfDay, minutesToTime, timeToMinutes, minutesBetween } from '@clinks/domain/dates';
import type { Appointment } from '@clinks/domain/appointments';
import type { UserId } from '@clinks/domain/ids';
import type { PlanningModel } from './planning.svelte';
import type { Workspace } from '../../workspace.svelte';
import type { GridPreview } from '../calendar/grid-types';
import type { GridSelection } from '../calendar/time-grid.svelte';
import { toast } from 'svelte-sonner';

export class TourActions {
	editing = $state.raw<Appointment[] | null>(null);
	assignment = $state.raw<{ visitId: Appointment['id']; target?: number; person?: string } | null>(null);
	busy = $state(false);
	constructor(
		readonly workspace: Workspace,
		readonly model: PlanningModel,
		readonly selection: GridSelection,
	) {}
	get zone() {
		return this.model.slots?.timeZone ?? this.workspace.session.tenant?.timeZone ?? 'Europe/Zurich';
	}
	readonly officeClock = $derived(
		new Intl.DateTimeFormat('en-GB', { timeZone: this.zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
	);
	// The shared calendar grid displays browser time. Arrival windows and the service
	// API use the office wall clock, even while a planner is travelling.
	window = (v: Appointment) => {
		const window = v.arrivalWindow;
		if (!window) return null;
		const day = zonedDays(this.zone)(calendarDateIn(v.start, this.zone));
		const display = (value: string) =>
			minutesToTime(minutesOfDay(new Date(day.boundary(timeToMinutes(value), true)).toISOString()));
		return { from: display(window.from), to: display(window.to) };
	};
	preview = (source: Appointment, pointer: number, userId: UserId): GridPreview | null => {
		if (source.assigneeId || source.reserveState) return null;
		const day = this.model.slots;
		const instant = atTime(this.model.date, minutesToTime(pointer));
		const target = timeToMinutes(this.officeClock.format(new Date(instant)));
		const choices = this.selection.group ?? [source];
		const appointment = day ? (nearestVisit(choices, target, day.timeZone)?.visit ?? source) : source;
		const placement =
			day && calendarDateIn(instant, day.timeZone) === day.date && selectable(appointment)
				? findPlacement([appointment], target, userId, day)
				: null;
		const label = [
			this.model.label(appointment),
			this.describe(placement),
			this.workspace.t('ui.ws.tour.minutes', { count: minutesBetween(appointment.start, appointment.end) }),
		].join(' · ');
		return { appointment, target, minutes: placement ? minutesOfDay(placement.start) : pointer, placement, label };
	};
	describe(slot: Placement | null, office = false) {
		const { i18n } = this.workspace;
		const t = this.workspace.t.bind(this.workspace);
		if (!slot) return t(this.model.slots ? 'ui.ws.spitex.no_slot' : 'ui.ws.tour.unavailable');
		const format = (value: string) => (office ? this.officeClock.format(new Date(value)) : i18n.time(value));
		return format(slot.start) + '–' + format(slot.end) + (slot.outside ? ' · ' + t('ui.ws.spitex.drop_outside') : '');
	}
	drop(preview?: GridPreview | null) {
		if (!preview?.placement) {
			toast.error(this.describe(null));
			void this.model.resource.reload(true);
			return;
		}
		const { placement, appointment, target } = preview;
		if (placement.outside) this.assignment = { visitId: appointment.id, target, person: placement.userId };
		else void this.save(appointment, target, placement, false);
	}
	async save(visit: Appointment, target: number, expected: Placement, confirmed: boolean) {
		if (this.busy) return;
		this.busy = true;
		try {
			const date = this.model.date;
			const result = await this.workspace.run(
				() => this.workspace.capacity.place({ date, target, expected, confirmed }),
				{
					success: expected.outside ? 'ui.ws.spitex.assigned_outside' : 'ui.ws.spitex.assigned',
					successParams: { title: this.model.label(visit) },
				},
			);
			this.assignment = null;
			if (result)
				this.model.resource.patch((data) => ({
					...data,
					visits: data.visits.map((v) =>
						v.id === result.visitId
							? {
									...v,
									assigneeId: result.userId as UserId,
									start: result.start,
									end: result.end,
									revision: result.revision + 1,
								}
							: v,
					),
				}));
			await this.model.resource.reload(true);
		} finally {
			this.busy = false;
		}
	}
}
