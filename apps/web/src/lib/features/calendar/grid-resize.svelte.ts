import type { Appointment } from '@clinks/domain/appointments';
import { atTime, minutesOfDay, minutesToTime } from '@clinks/domain/dates';
import { appointmentMinutes } from '@clinks/domain/layout';
import type { GridScale } from './grid-scale.svelte';
import type { GridColumn, GridHandlers } from './grid-types';

type Edge = 'start' | 'end';
type Minutes = ReturnType<typeof appointmentMinutes>;

interface ResizeTarget {
	columns(): readonly GridColumn[];
	canEdit(appointment: Appointment): boolean;
	resize: GridHandlers['resize'];
}

interface Gesture {
	appointment: Appointment;
	column: Pick<GridColumn, 'key' | 'date' | 'assigneeId'>;
	edge: Edge;
	track: HTMLElement;
	handle: HTMLElement;
	pointerId: number;
	anchor: number;
	axis: GridScale['axis'];
	step: number;
}

function adjusted(appointment: Appointment, edge: Edge, delta: number, scale: GridScale): Minutes {
	const times = appointmentMinutes(appointment);
	if (delta === 0) return times;
	const min = edge === 'start' ? scale.start : Math.max(scale.start, times.start + scale.step);
	const max = edge === 'start' ? Math.min(scale.end, times.end - scale.step) : scale.end;
	if (min <= max) times[edge] = Math.max(min, Math.min(max, times[edge] + delta));
	return times;
}

export class GridResize {
	readonly #scale: GridScale;
	readonly #target: ResizeTarget;
	#active: Gesture | null = null;
	preview = $state.raw<(Minutes & { id: string }) | null>(null);

	constructor(scale: GridScale, target: ResizeTarget) {
		this.#scale = scale;
		this.#target = target;
	}

	begin(event: PointerEvent, appointment: Appointment, column: GridColumn, edge: Edge) {
		if (this.#active || !this.#target.canEdit(appointment) || event.button !== 0 || !event.isPrimary) return;
		const handle = event.currentTarget as HTMLElement;
		const track = handle.closest<HTMLElement>('[data-grid-column]');
		if (!track) return;
		event.preventDefault();
		event.stopPropagation();
		handle.setPointerCapture(event.pointerId);
		const { key, date, assigneeId } = column;
		this.#active = {
			appointment: { ...appointment },
			column: { key, date, assigneeId },
			edge,
			track,
			handle,
			pointerId: event.pointerId,
			anchor: this.#scale.minuteAt(event, track),
			axis: this.#scale.axis,
			step: this.#scale.step,
		};
		this.preview = { id: appointment.id, ...appointmentMinutes(appointment) };
	}

	move(event: PointerEvent) {
		const gesture = this.#active;
		if (!gesture || event.pointerId !== gesture.pointerId) return;
		if (gesture.axis !== this.#scale.axis || gesture.step !== this.#scale.step) return this.cancel();
		const { edge, appointment, anchor, step, track } = gesture;
		const delta = Math.round((this.#scale.minuteAt(event, track) - anchor) / step) * step;
		const times = adjusted(appointment, edge, delta, this.#scale);
		if (this.preview?.[edge] !== times[edge]) this.preview = { id: appointment.id, ...times };
	}

	finish(event: PointerEvent) {
		this.move(event);
		const gesture = this.#active;
		if (!gesture || event.pointerId !== gesture.pointerId || !this.preview) return;
		const { appointment, column, edge } = gesture;
		const minutes = this.preview[edge];
		this.cancel();
		const track = this.#target
			.columns()
			.find((c) => c.key === column.key && c.date === column.date && c.assigneeId === column.assigneeId);
		const current = track?.appointments.find((a) => a.id === appointment.id);
		if (
			!current ||
			current.revision !== appointment.revision ||
			current.start !== appointment.start ||
			current.end !== appointment.end
		)
			return;
		this.#commit(current, column.date, edge, minutes);
	}

	cancel(event?: PointerEvent) {
		const gesture = this.#active;
		if (!gesture || (event && event.pointerId !== gesture.pointerId)) return;
		this.#active = null;
		this.preview = null;
		const { handle, pointerId } = gesture;
		if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
	}

	key(event: KeyboardEvent, appointment: Appointment, column: GridColumn) {
		const { earlierKey, laterKey, step } = this.#scale;
		if (
			this.#active ||
			!event.altKey ||
			(event.key !== earlierKey && event.key !== laterKey) ||
			!this.#target.canEdit(appointment)
		)
			return;
		event.preventDefault();
		const edge = event.shiftKey ? 'end' : 'start';
		const delta = event.key === earlierKey ? -step : step;
		const times = adjusted(appointment, edge, delta, this.#scale);
		this.#commit(appointment, column.date, edge, times[edge]);
	}

	#commit(appointment: Appointment, date: GridColumn['date'], edge: Edge, minutes: number) {
		if (!this.#target.canEdit(appointment) || minutes === appointmentMinutes(appointment)[edge]) return;
		const changed = atTime(date, minutesToTime(minutes));
		// Reject a non-existent wall time (spring forward), preserving the other instant even across midnight.
		if (minutesOfDay(changed) !== minutes % 1440) return;
		const times = { start: appointment.start, end: appointment.end, [edge]: changed };
		if (Date.parse(times.start) < Date.parse(times.end)) this.#target.resize(appointment, times);
	}
}
