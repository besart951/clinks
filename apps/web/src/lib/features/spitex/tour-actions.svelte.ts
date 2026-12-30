import type { Appointment } from '@clinks/domain/appointments';
import { atTime, minutesBetween, minutesOfDay, minutesToTime, timeToMinutes } from '@clinks/domain/dates';
import type { UserId } from '@clinks/domain/ids';
import { findPlacement, nearestVisit, selectable, type Placement } from '@clinks/domain/tour-slots';
import { calendarDateIn, zonedDays } from '@clinks/domain/zoned-day';
import { SvelteSet } from 'svelte/reactivity';
import type { Workspace } from '../../workspace-context.ts';
import type { GridPreview } from '../calendar/grid-types';
import type { GridSelection } from '../calendar/time-grid.svelte';
import type { PlanningModel } from './planning.svelte';

type TourActionsContext = Pick<Workspace, 'run' | 't'> & {
	readonly notify: Pick<Workspace['notify'], 'error'>;
	readonly capacity: Pick<Workspace['capacity'], 'place'>;
	readonly i18n: Pick<Workspace['i18n'], 'time'>;
	readonly session: Pick<Workspace['session'], 'tenant'>;
};

export class TourActions {
	editing = $state.raw<Appointment[] | null>(null);
	/** The open visit in the panel beside the plan. */
	assignment = $state.raw<{ visitId: Appointment['id']; tab: 'assign' | 'series' } | null>(null);
	/** The visit whose client's week plan is open; `repeat` starts with repeating its assignment. */
	week = $state.raw<{ visit: Appointment; repeat: boolean } | null>(null);
	readonly pending = new SvelteSet<Appointment['id']>();
	get busy() {
		return !!this.assignment && this.pending.has(this.assignment.visitId);
	}
	canMove = (v: Appointment) =>
		v.status !== 'done' && v.status !== 'cancelled' && !v.billedInvoiceId && !this.pending.has(v.id);
	constructor(
		readonly workspace: TourActionsContext,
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
	preview = (source: Appointment, pointer: number, userId: UserId | null): GridPreview | null => {
		if (source.reserveState) return null;
		if (source.assigneeId) {
			const { start, end, outside } = this.model.moveTimes(source, userId, userId ? pointer : null);
			const time =
				source.durationOnly && !userId
					? this.workspace.t('ui.ws.tour.flex')
					: this.workspace.i18n.time(start) + '–' + this.workspace.i18n.time(end);
			return {
				kind: userId ? 'move' : 'release',
				appointment: source,
				minutes: minutesOfDay(start),
				label: this.model.label(source),
				outside,
				timing:
					time +
					' · ' +
					this.workspace.t('ui.ws.tour.minutes', { count: minutesBetween(start, end) }) +
					(outside ? ' · ' + this.workspace.t('ui.ws.spitex.drop_outside') : ''),
			};
		}
		if (!userId) return null;
		const day = this.model.slots;
		const instant = atTime(this.model.date, minutesToTime(pointer));
		const target = timeToMinutes(this.officeClock.format(new Date(instant)));
		const choices = this.selection.group ?? [source];
		const appointment = day ? (nearestVisit(choices, target, day.timeZone)?.visit ?? source) : source;
		const placement =
			day && calendarDateIn(instant, day.timeZone) === day.date && selectable(appointment)
				? findPlacement([appointment], target, userId, day)
				: null;
		return this.#placed(appointment, target, placement, pointer);
	};
	/** The same preview for a person chosen beside the plan, at a start in office time. */
	propose(visit: Appointment, target: number, userId: UserId): GridPreview {
		const day = this.model.slots;
		const [instant] = day ? zonedDays(day.timeZone)(day.date).instants(target) : [];
		const pointer = instant === undefined ? target : minutesOfDay(new Date(instant).toISOString());
		return this.#placed(visit, target, day ? findPlacement([visit], target, userId, day) : null, pointer);
	}
	#placed(appointment: Appointment, target: number, placement: Placement | null, pointer: number): GridPreview {
		const timing = [
			placement ? this.describe(placement) : minutesToTime(pointer) + ' · ' + this.describe(null),
			this.workspace.t('ui.ws.tour.minutes', { count: minutesBetween(appointment.start, appointment.end) }),
		].join(' · ');
		return {
			kind: 'place',
			appointment,
			target,
			minutes: placement ? minutesOfDay(placement.start) : pointer,
			placement,
			label: this.model.label(appointment),
			timing,
		};
	}
	/** The minutes the shown place would add to a person's day, for the load in their row. */
	readonly projected = $derived.by(() => {
		const { dragging, hover, proposed } = this.selection;
		const key = dragging ? hover?.key : proposed?.key;
		const person = key && this.model.slots?.people.find((row) => row.userId === key)?.userId;
		if (!person || dragging?.assigneeId === person) return null;
		const preview = dragging ? this.preview(dragging, hover!.minutes, person as UserId) : proposed!.preview;
		if (!preview || (preview.kind === 'place' && !preview.placement)) return null;
		return { userId: person, minutes: minutesBetween(preview.appointment.start, preview.appointment.end) };
	});
	describe(slot: Placement | null, office = false) {
		const { i18n } = this.workspace;
		const t = this.workspace.t.bind(this.workspace);
		if (!slot) return t(this.model.slots ? 'ui.ws.spitex.no_slot' : 'ui.ws.tour.unavailable');
		const format = (value: string) => (office ? this.officeClock.format(new Date(value)) : i18n.time(value));
		return format(slot.start) + '–' + format(slot.end) + (slot.outside ? ' · ' + t('ui.ws.spitex.drop_outside') : '');
	}
	drop(preview?: GridPreview | null) {
		if (preview?.kind !== 'place' || !preview.placement) {
			this.workspace.notify.error(this.describe(null));
			void this.model.resource.reload(true);
			return;
		}
		const { placement, appointment, target } = preview;
		void this.save(appointment, target, placement);
	}
	// A second visit can be placed immediately, even while the first request is still in flight.
	async #whileSaving(visit: Appointment, save: () => Promise<void>) {
		if (!this.canMove(visit)) return;
		this.pending.add(visit.id);
		try {
			await save();
		} finally {
			this.pending.delete(visit.id);
		}
	}
	move(visit: Appointment, assigneeId: UserId | null, minutes: number) {
		return this.#whileSaving(visit, () => this.model.assign(visit, assigneeId, assigneeId ? minutes : null));
	}
	save(visit: Appointment, target: number, expected: Placement, onError?: (message: string) => void) {
		return this.#whileSaving(visit, async () => {
			const date = this.model.date;
			const result = await this.workspace.run(() => this.workspace.capacity.place({ date, target, expected }), {
				success: expected.outside ? 'ui.ws.spitex.assigned_outside' : 'ui.ws.spitex.assigned',
				successParams: { title: this.model.label(visit) },
				onError,
			});
			if (result) {
				if (this.assignment?.visitId === visit.id) this.assignment = null;
				this.model.resource.patch((data) => ({
					...data,
					visits: data.visits.map((v) =>
						v.id === result.visitId && v.revision <= result.revision
							? {
									...v,
									assigneeId: result.userId as UserId,
									preferredTimes: visit.durationOnly ? null : { start: visit.start, end: visit.end },
									start: result.start,
									end: result.end,
									revision: result.revision + 1,
								}
							: v,
					),
				}));
			}
			await this.model.resource.reload(true);
		});
	}
}
