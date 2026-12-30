import type { Appointment } from '@clinks/domain/appointments';
import { timeToMinutes, toCalendarDate } from '@clinks/domain/dates';
import type { Preferences } from '../../platform/types.ts';
import { GridResize } from './grid-resize.svelte';
import { GridScale } from './grid-scale.svelte';
import type { GridColumn, GridHandlers, GridPreview, GridView } from './grid-types';
import { appointmentPress, GridPress, slotPress } from './press';
import { TimeZoom } from './zoom.svelte';

/**
 * What a page and its time grid share: the marked appointment (a click marks it, a double click opens it), the one
 * being dragged (also from a list beside the grid) and the one pointed at outside the grid, whose arrival window then
 * shows. A page can also propose a place for an appointment, which the grid shows like a drag.
 */
export class GridSelection {
	selectedId = $state<string | null>(null);
	group = $state.raw<Appointment[] | null>(null);
	dragging = $state<Appointment | null>(null);
	focus = $state<Appointment | null>(null);
	/** Where a drop would land: the column under the pointer and the start there. */
	hover = $state<{ key: string; minutes: number } | null>(null);
	/** A place proposed beside the grid, e.g. the person pointed at in a panel. */
	proposed = $state.raw<{ key: string; preview: GridPreview } | null>(null);
}

interface GridInput {
	columns: GridColumn[];
	handlers: GridHandlers;
	selection: GridSelection;
	view: GridView;
}

/**
 * The time grid's behaviour: creating on free time, marking and opening, dragging onto a column, resizing by an edge
 * or with Alt + arrows, the info card on hover and the summary sheet a finger gets instead. The layout lives in the
 * components; the geometry in `scale`.
 */
export class TimeGridModel {
	readonly scale: GridScale;
	pointer = $state.raw({ clientX: 0, clientY: 0 });
	/** The appointment under the pointer in the grid, for its arrival window. */
	pointed = $state<Appointment | null>(null);
	/** The appointment whose info card is open; none while dragging or resizing. */
	peek = $state<string | null>(null);
	/** A finger cannot hover: a tap shows the same summary in a sheet, with a button to open the appointment. */
	touchPeek = $state.raw<Appointment | null>(null);
	readonly resize: GridResize;
	readonly #input: () => GridInput;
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
		this.resize = new GridResize(this.scale, {
			columns: () => this.columns,
			canEdit: (appointment) => this.canMove(appointment),
			resize: (appointment, times) => this.handlers.resize(appointment, times),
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
	get hover() {
		return this.selection.hover;
	}
	set hover(value) {
		this.selection.hover = value;
	}
	get editable() {
		return this.view.editable ?? false;
	}
	get density() {
		return this.view.density ?? 'standard';
	}

	readonly suggested = $derived.by(() => {
		const { dragging, proposed } = this.selection;
		if (!dragging) return proposed?.preview ?? null;
		if (!this.hover || !this.handlers.preview) return null;
		const userId = this.columns.find((c) => c.key === this.hover?.key)?.assigneeId;
		return userId !== undefined ? this.handlers.preview(dragging, this.hover.minutes, userId) : null;
	});
	/** The column the shown place is in: under the pointer while dragging, else the proposed one. */
	readonly landing = $derived(this.hover?.key ?? this.selection.proposed?.key);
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

	/** How the shown place reads: impossible, outside the arrival window, inside it, or simply free. */
	readonly tone = $derived.by(() => {
		if (this.suggested?.kind === 'place' && !this.suggested.placement) return 'destructive';
		if (this.outside) return 'warning';
		return this.suggested?.appointment.arrivalWindow ? 'success' : 'primary';
	});

	setPeek(id: string, open: boolean) {
		if (open && (this.selection.dragging || this.resize.preview || this.press.touched)) return;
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
		if (event.target instanceof Element && event.target.closest('[data-grid-handle]')) return;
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
		return appointment.status !== 'cancelled' && this.editable && (this.handlers.canMove?.(appointment) ?? true);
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

	appointmentKey(event: KeyboardEvent, appointment: Appointment, column: GridColumn) {
		if (event.key === 'Escape' && this.selection.selectedId === appointment.id) this.selection.selectedId = null;
		this.resize.key(event, appointment, column);
	}
}
