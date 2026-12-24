import { atTime, minutesToTime, timeToMinutes, toCalendarDate } from '@clinks/domain/dates';
import type { Appointment } from '@clinks/domain/appointments';

import { GridScale } from './grid-scale.svelte';
import { appointmentPress, GridPress, slotPress } from './press';
import type { GridColumn, GridHandlers, GridView } from './grid-types';
import { TimeZoom } from './zoom.svelte';
import type { Preferences } from '../../platform/types.ts';

/**
 * What a page and its time grid share: the marked appointment (a click marks it, a double click opens it), the one
 * being dragged (also from a list beside the grid) and the one pointed at outside the grid, whose arrival window then
 * shows.
 */
export class GridSelection {
	selectedId = $state<string | null>(null);
	group = $state.raw<Appointment[] | null>(null);
	dragging = $state<Appointment | null>(null);
	focus = $state<Appointment | null>(null);
}

interface GridInput {
	columns: GridColumn[];
	handlers: GridHandlers;
	selection: GridSelection;
	view: GridView;
}

type Edge = 'start' | 'end';

function minutesOf(timestamp: string) {
	const date = new Date(timestamp);
	return date.getHours() * 60 + date.getMinutes();
}

/**
 * The time grid's behaviour: creating on free time, marking and opening, dragging onto a column, resizing by an edge
 * or with Alt + arrows, the info card on hover and the summary sheet a finger gets instead. The layout lives in the
 * components; the geometry in `scale`.
 */
export class TimeGridModel {
	readonly scale: GridScale;
	/** Where a drop would land: the column under the pointer and the start there. */
	hover = $state<{ key: string; minutes: number } | null>(null);
	pointer = $state.raw({ clientX: 0, clientY: 0 });
	/** The appointment under the pointer in the grid, for its arrival window. */
	pointed = $state<Appointment | null>(null);
	/** The appointment whose info card is open; none while dragging or resizing. */
	peek = $state<string | null>(null);
	/** A finger cannot hover: a tap shows the same summary in a sheet, with a button to open the appointment. */
	touchPeek = $state.raw<Appointment | null>(null);
	/** The appointment whose edge is being dragged, with its new times in minutes of the day. */
	resizing = $state<{ id: string; start: number; end: number } | null>(null);
	readonly #input: () => GridInput;
	#resize: {
		appointment: Appointment;
		column: GridColumn;
		edge: Edge;
		track: HTMLElement;
		pointerId: number;
	} | null = null;
	/** The click that follows a resize must not open the appointment. */
	#swallowClick = false;
	/** The last press came from a finger: the hover card stays shut (focus returning from the sheet would open it). */
	readonly press = new GridPress();

	constructor(input: () => GridInput, preferences: Preferences) {
		this.#input = input;
		const ownZoom = new TimeZoom(preferences);
		this.scale = new GridScale(() => {
			const { view } = this.#input();
			return {
				fullDay: view.fullDay,
				axis: view.axis ?? 'vertical',
				zoom: view.zoom ?? ownZoom,
				labelWidth: view.labelWidth,
			};
		});
	}

	get columns() {
		return this.#input().columns;
	}
	get handlers() {
		return this.#input().handlers;
	}
	get view() {
		return this.#input().view;
	}
	get selection() {
		return this.#input().selection;
	}
	get editable() {
		return this.view.editable ?? false;
	}
	get density() {
		return this.view.density ?? 'standard';
	}

	readonly suggested = $derived.by(() => {
		const { dragging } = this.selection;
		if (!dragging || !this.hover || !this.handlers.preview) return null;
		const userId = this.columns.find((c) => c.key === this.hover?.key)?.assigneeId;
		return userId !== undefined ? this.handlers.preview(dragging, this.hover.minutes, userId) : null;
	});
	/** Whose arrival window shows: the one being dragged, else the one pointed at here or in a list. */
	readonly arrival = $derived.by(() => {
		const windowed = this.suggested?.appointment ?? this.selection.dragging ?? this.selection.focus ?? this.pointed;
		if (!windowed?.arrivalWindow) return null;
		const { from, to } = this.handlers.arrival?.(windowed) ?? windowed.arrivalWindow;
		return {
			date: toCalendarDate(windowed.start),
			from: timeToMinutes(from),
			to: timeToMinutes(to),
			window: `${from}–${to}`,
		};
	});
	/** The one column that names the window: the one under the pointer while dragging, else the first of that day. */
	readonly labelled = $derived.by(() => {
		const arrival = this.arrival;
		if (!arrival) return null;
		return this.hover?.key ?? this.columns.find((column) => column.date === arrival.date)?.key ?? null;
	});
	/** New assignments use the suggested start. Manual moves keep the pointer time. */
	readonly outside = $derived.by(() => {
		if (this.suggested)
			return this.suggested.kind === 'place' ? !!this.suggested.placement?.outside : this.suggested.outside;
		const { arrival, hover } = this;
		return (
			!!this.selection.dragging && !!arrival && !!hover && (hover.minutes < arrival.from || hover.minutes > arrival.to)
		);
	});

	setPeek(id: string, open: boolean) {
		if (open && (this.selection.dragging || this.resizing || this.press.touched)) return;
		if (open) this.peek = id;
		else if (this.peek === id) this.peek = null;
	}

	slotClick(event: MouseEvent, column: GridColumn) {
		if (event.target !== event.currentTarget) return;
		const action = slotPress(this.press.source(event), this.selection.selectedId !== null);
		if (action === 'clear') this.selection.selectedId = null;
		else if (action === 'create' && this.editable)
			this.handlers.create(
				column.date,
				this.scale.minutesAt(event, event.currentTarget as HTMLElement),
				column.assigneeId,
			);
	}

	appointmentClick(event: MouseEvent, appointment: Appointment) {
		this.peek = null;
		if (this.#swallowClick) return;
		const action = appointmentPress(this.press.source(event), this.selection.selectedId === appointment.id, true);
		if (action === 'open') this.handlers.open(appointment);
		else this.selection.selectedId = appointment.id;
		if (action === 'peek') this.touchPeek = appointment;
	}

	openPeeked() {
		const appointment = this.touchPeek;
		this.touchPeek = null;
		if (appointment) this.handlers.open(appointment);
	}

	canMove(appointment: Appointment) {
		return this.editable && (this.handlers.canMove?.(appointment) ?? true);
	}

	dragStart(event: DragEvent, appointment: Appointment) {
		if (!this.canMove(appointment)) return event.preventDefault();
		this.peek = null;
		this.pointed = null;
		this.selection.group = null;
		this.selection.dragging = appointment;
		event.dataTransfer?.setData('text/plain', appointment.id);
	}

	dragEnd() {
		this.selection.group = null;
		this.selection.dragging = null;
		this.hover = null;
	}

	dragOver(event: DragEvent, column: GridColumn) {
		if (!this.selection.dragging) return;
		this.pointer = { clientX: event.clientX, clientY: event.clientY };
		this.#position(event.currentTarget as HTMLElement, column);
		if (this.hover) event.preventDefault();
	}

	/** Native edge scrolling can move the time axis under a stationary pointer without a new dragover. */
	watchDragScroll(frame: HTMLElement) {
		if (!this.selection.dragging) return;
		const refresh = () => {
			if (!this.hover) return;
			const { clientX, clientY } = this.pointer;
			const track = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('[data-grid-column]');
			const column = track && frame.contains(track) && this.columns.find((c) => c.key === track.dataset.gridColumn);
			if (track && column) this.#position(track, column);
			else this.hover = null;
		};
		window.addEventListener('scroll', refresh, true);
		return () => window.removeEventListener('scroll', refresh, true);
	}

	#position(track: HTMLElement, column: GridColumn) {
		const { dragging } = this.selection;
		if (!dragging || !this.canMove(dragging) || (this.handlers.preview && !dragging.assigneeId && !column.assigneeId)) {
			this.hover = null;
			return;
		}
		const minutes = this.scale.minutesAt(
			this.pointer,
			track,
			this.handlers.preview && !dragging.assigneeId ? 5 : undefined,
		);
		// Moving within one time step only moves the label, without recalculating the visit and capacity.
		if (this.hover?.key !== column.key || this.hover.minutes !== minutes) this.hover = { key: column.key, minutes };
	}

	drop(event: DragEvent, column: GridColumn) {
		event.preventDefault();
		const dragging = this.selection.dragging;
		this.dragOver(event, column);
		if (dragging && this.hover?.key === column.key) {
			this.handlers.drop(dragging, column.date, this.hover.minutes, column.assigneeId, this.suggested);
		}
		this.dragEnd();
	}

	private endMinute(appointment: Appointment) {
		return this.scale.end === 1440 && toCalendarDate(appointment.end) > toCalendarDate(appointment.start)
			? 1440
			: minutesOf(appointment.end);
	}

	startResize(event: PointerEvent, appointment: Appointment, column: GridColumn, edge: Edge) {
		if (!this.canMove(appointment) || event.button !== 0) return;
		// Stops the native drag of the appointment and the click that would open it.
		event.preventDefault();
		event.stopPropagation();
		const handle = event.currentTarget as HTMLElement;
		const track = handle.closest<HTMLElement>('[data-grid-column]');
		if (!track) return;
		handle.setPointerCapture(event.pointerId);
		this.peek = null;
		this.#resize = { appointment, column, edge, track, pointerId: event.pointerId };
		this.resizing = { id: appointment.id, start: minutesOf(appointment.start), end: this.endMinute(appointment) };
	}

	moveResize(event: PointerEvent) {
		const resize = this.#resize;
		const resizing = this.resizing;
		if (!resize || !resizing || event.pointerId !== resize.pointerId) return;
		const minutes = this.scale.snapped(event, resize.track);
		this.resizing =
			resize.edge === 'start'
				? { ...resizing, start: Math.max(this.scale.start, Math.min(minutes, resizing.end - this.scale.step)) }
				: { ...resizing, end: Math.min(this.scale.end, Math.max(minutes, resizing.start + this.scale.step)) };
	}

	endResize(event: PointerEvent | null, cancel = false) {
		const resize = this.#resize;
		if (!resize || (event && event.pointerId !== resize.pointerId)) return;
		const times = this.resizing;
		this.#resize = null;
		this.resizing = null;
		this.#swallowClick = true;
		setTimeout(() => (this.#swallowClick = false), 0);
		if (cancel || !times) return;
		this.#retime(resize.appointment, resize.column, times);
	}

	/** Escape cancels a resize in progress. */
	cancelResize() {
		if (this.#resize) this.endResize(null, true);
	}

	/** Keyboard alternative: Alt + arrows along the time axis move the start, with Shift the end, in 15 minutes. */
	appointmentKey(event: KeyboardEvent, appointment: Appointment, column: GridColumn) {
		const { earlierKey, laterKey } = this.scale;
		if (event.key === 'Escape' && this.selection.selectedId === appointment.id) this.selection.selectedId = null;
		if (!this.canMove(appointment) || !event.altKey || (event.key !== earlierKey && event.key !== laterKey)) return;
		event.preventDefault();
		const delta = event.key === earlierKey ? -this.scale.step : this.scale.step;
		let start = minutesOf(appointment.start);
		let end = this.endMinute(appointment);
		if (event.shiftKey) end = Math.min(this.scale.end, Math.max(start + this.scale.step, end + delta));
		else start = Math.max(this.scale.start, Math.min(end - this.scale.step, start + delta));
		this.#retime(appointment, column, { start, end });
	}

	#retime(appointment: Appointment, column: GridColumn, times: { start: number; end: number }) {
		this.handlers.resize(appointment, {
			start: atTime(column.date, minutesToTime(times.start)),
			end: atTime(column.date, minutesToTime(times.end)),
		});
	}
}
