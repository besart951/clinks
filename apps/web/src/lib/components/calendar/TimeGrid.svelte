<script lang="ts" module>
	import type { UserId } from '@clinks/domain/ids';
	import type { Appointment, CalendarDate } from '@clinks/domain/types';
	import type { Snippet } from 'svelte';
	import type { TimeZoom as SharedZoom } from '#lib/features/calendar/zoom.svelte';

	export interface GridColumn {
		key: string;
		bands?: import('#lib/features/booking/calendar-availability.svelte').CalendarBand[];
		label: string;
		sublabel?: string;
		date: CalendarDate;
		assigneeId?: UserId | null;
		appointments: Appointment[];
		highlight?: boolean;
		/** Draws the current time across this row or column; implied by `highlight` (today in the calendar). */
		now?: boolean;
		/** Height of this row in the horizontal layout, in pixels (64 by default). */
		size?: number;
		/** Makes the label a link, e.g. to the staff member's page. */
		href?: string;
		/** A button shown on hover that hides this column, e.g. a weekday. */
		hide?: { label: string; run: () => void };
		/** A day's head as in the design: the weekday small above its number (today in a circle); `label` is read out. */
		day?: { weekday: string; number: number };
	}

	export interface GridHandlers {
		open(appointment: Appointment): void;
		create(date: CalendarDate, minutes: number, assigneeId: UserId | null | undefined): void;
		drop(appointment: Appointment, date: CalendarDate, minutes: number, assigneeId: UserId | null | undefined): void;
		/** New start and end after dragging the top or bottom edge of an appointment. */
		resize(appointment: Appointment, times: { start: string; end: string }): void;
		label?(appointment: Appointment): string;
		/** A second, quieter line under the start and label, e.g. the service. */
		detail?(appointment: Appointment): string | null;
		color(appointment: Appointment): string;
		/** Name of the person the appointment is assigned to, for the info card on hover. */
		assignee(appointment: Appointment): string | null;
		/** The assignee's initials (or «Offen») at the block's top right, beside its start. */
		short?(appointment: Appointment): string | null;
		/** A short note that marks an appointment, e.g. «changed since the release»; shown as a dot and read out. */
		mark?(appointment: Appointment): string | null;
	}

	export type TimeAxis = 'vertical' | 'horizontal';

	/** How a page dresses the grid; everything optional. */
	export interface GridView {
		/** A zoom the page shares with its own controls (the density, «⋯»); the grid then shows none of its own. */
		zoom?: SharedZoom;
		/** Fills the top-left cell, e.g. the week or the day and its planned hours; gets the label width. */
		corner?: Snippet<[number]>;
		/** How much a block shows: one line (`compact`), or start, name and detail (`standard`, `comfort`). */
		density?: 'compact' | 'standard' | 'comfort';
		/** Replaces the row label (horizontal) or column head (vertical); gets the label width it has (horizontal). */
		head?: Snippet<[GridColumn, number]>;
		/** What a column holds without a time (tasks due that day), under its label. */
		allDay?: Snippet<[GridColumn]>;
		/** Width of the row labels in the horizontal layout, in pixels. */
		labelWidth?: number;
		/** Makes the row labels' width draggable (horizontal layout); the page keeps the width. */
		labelResize?: { label: string; min: number; max: number; onresize(width: number): void; oncommit(): void };
	}
</script>

<script lang="ts">
	import AppointmentPeek from './AppointmentPeek.svelte';
	import { layoutDay } from '@clinks/domain/layout';
	import { atTime, minutesToTime, timeToMinutes, toCalendarDate } from '@clinks/domain/dates';
	import { dayEndMinutes, dayStartMinutes } from '#lib/features/calendar/calendar.svelte';
	import { appointmentPress, slotPress } from '#lib/features/calendar/press';
	import { TimeZoom, maxZoom } from '#lib/features/calendar/zoom.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import * as HoverCard from '@clinks/ui/components/ui/hover-card';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import { Button } from '@clinks/ui/components/ui/button';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import ResizeHandle from '@clinks/ui/kit/ResizeHandle.svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import Minus from '@lucide/svelte/icons/minus';
	import { tick } from 'svelte';

	let {
		columns,
		handlers,
		editable,
		axis = 'vertical',
		dragging = $bindable(null),
		focus = null,
		selectedId = $bindable(null),
		view = {},
	}: {
		columns: GridColumn[];
		handlers: GridHandlers;
		editable: boolean;
		/** Vertical: time runs down, one column per person or day. Horizontal: time runs right, one row each. */
		axis?: TimeAxis;
		/** The appointment being dragged; bindable so a list outside the grid can drag onto it. */
		dragging?: Appointment | null;
		/** An appointment pointed at outside the grid (an open visit in a list): its arrival window shows. */
		focus?: Appointment | null;
		/** The marked appointment: a click marks it, a double click opens it (see `appointmentPress`). */
		selectedId?: string | null;
		view?: GridView;
	} = $props();
	const workspace = useWorkspace();
	const horizontal = $derived(axis === 'horizontal');
	const range = dayEndMinutes - dayStartMinutes;
	let frame: HTMLElement;
	let header = $state(44);
	let available = $state(0);
	let width = $state(0);
	const gridId = $props.id();
	/** Height of the horizontal layout's rows, for the label column's resize handle. */
	let rowsHeight = $state(0);
	/** Width of the row labels in the horizontal layout; narrower on a phone. */
	const labelWidth = $derived(
		width > 0 && width < 640 ? Math.min(view.labelWidth ?? 160, 128) : (view.labelWidth ?? 160),
	);
	/**
	 * Never smaller than this, so short appointments stay readable; grows to fill the window. On a phone a
	 * half-hour visit needs room for two lines it can be tapped on.
	 */
	const minPixelsPerMinute = $derived(horizontal ? 1.2 : width > 0 && width < 640 ? 1.5 : 0.9);
	const ownZoom = new TimeZoom(workspace.platform.preferences);
	const zoom = $derived(view.zoom ?? ownZoom);
	const density = $derived(view.density ?? 'standard');
	const zoomed = $derived(zoom.of(axis) > 1);
	/** Fits the day into the window, then stretched by the zoom (Ctrl + wheel or the buttons above the grid). */
	const pixelsPerMinute = $derived(
		Math.max(minPixelsPerMinute, horizontal ? (width - labelWidth) / range : (available - header) / range) *
			zoom.of(axis),
	);

	/**
	 * Ctrl + wheel (or a trackpad pinch, which the browser sends as one) over the grid stretches its time axis instead
	 * of zooming the page. The time under the pointer stays under the pointer. A plain wheel still scrolls natively.
	 */
	$effect(() => {
		function onWheel(event: WheelEvent) {
			if (!event.ctrlKey && !event.metaKey) return;
			event.preventDefault();
			void zoomAround(horizontal ? event.clientX : event.clientY, () =>
				zoom.wheel(axis, event.deltaY, event.deltaMode),
			);
		}
		frame.addEventListener('wheel', onWheel, { passive: false });
		return () => frame.removeEventListener('wheel', onWheel);
	});

	/** Applies a zoom change and scrolls the frame so the time at `pointer` (a client coordinate) stays in place. */
	async function zoomAround(pointer: number, change: () => void) {
		const track = frame.querySelector<HTMLElement>('[data-grid-column]');
		if (!track) return change();
		const start = (rect: DOMRect) => (horizontal ? rect.left : rect.top);
		const minutes = (pointer - start(track.getBoundingClientRect())) / pixelsPerMinute;
		change();
		await tick();
		const moved = start(track.getBoundingClientRect()) + minutes * pixelsPerMinute - pointer;
		if (horizontal) frame.scrollLeft += moved;
		else frame.scrollTop += moved;
	}

	/** The buttons zoom around the middle of the visible part of the grid; a page's own controls call this too. */
	export function stepZoom(direction: 1 | -1 | 0) {
		const rect = frame.getBoundingClientRect();
		const middle = horizontal
			? (Math.max(rect.left + labelWidth, 0) + Math.min(rect.right, innerWidth)) / 2
			: (Math.max(rect.top + header, 0) + Math.min(rect.bottom, innerHeight)) / 2;
		void zoomAround(middle, () => (direction === 0 ? zoom.reset(axis) : zoom.step(axis, direction)));
	}

	/** Measures the space the grid can fill: the window's height (vertical) or the frame's width (DOM only). */
	$effect(() => {
		const measure = () => {
			// Position in the document, so a scrolled page measures the same as an unscrolled one.
			const top = frame.getBoundingClientRect().top + scrollY;
			available = Math.max(0, innerHeight - top - Number(frame.dataset.reserve ?? 0));
			header = frame.querySelector<HTMLElement>('[data-grid-head]')?.offsetHeight ?? 44;
			width = frame.clientWidth;
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(document.documentElement);
		// The frame also narrows when the sidebar opens.
		observer.observe(frame);
		addEventListener('resize', measure);
		return () => {
			observer.disconnect();
			removeEventListener('resize', measure);
		};
	});
	const hours = Array.from(
		{ length: (dayEndMinutes - dayStartMinutes) / 60 },
		(_, index) => dayStartMinutes / 60 + index,
	);
	let hover = $state<{ key: string; minutes: number } | null>(null);
	/** The appointment under the pointer in the grid, for its arrival window. */
	let pointed = $state<Appointment | null>(null);
	/** Whose arrival window shows: the one being dragged, else the one pointed at here or in a list. */
	const windowed = $derived(dragging ?? focus ?? pointed);
	const arrival = $derived(
		windowed?.arrivalWindow
			? {
					date: toCalendarDate(windowed.start),
					from: timeToMinutes(windowed.arrivalWindow.from),
					to: timeToMinutes(windowed.arrivalWindow.to),
					text: workspace.t('ui.ws.spitex.window', {
						window: `${windowed.arrivalWindow.from}–${windowed.arrivalWindow.to}`,
					}),
				}
			: null,
	);

	/** The one column that names the window: the one under the pointer while dragging, else the first of that day. */
	const labelled = $derived(
		arrival ? (hover?.key ?? columns.find((column) => column.date === arrival.date)?.key ?? null) : null,
	);

	/** A drop lands inside the arrival window: the start moves to its nearest edge. */
	function snap(minutes: number, appointment: Appointment) {
		if (!appointment.arrivalWindow) return minutes;
		return Math.min(
			timeToMinutes(appointment.arrivalWindow.to),
			Math.max(timeToMinutes(appointment.arrivalWindow.from), minutes),
		);
	}
	/** The appointment whose info card is open; none while dragging or resizing. */
	let peek = $state<string | null>(null);
	/** A finger cannot hover: a tap shows the same summary in a sheet, with a button to open the appointment. */
	let touchPeek = $state.raw<Appointment | null>(null);

	/** The last press came from a finger: the hover card stays shut (focus returning from the sheet would open it). */
	let touched = false;

	function setPeek(id: string, open: boolean) {
		if (open && (dragging || resizing || touched)) return;
		if (open) peek = id;
		else if (peek === id) peek = null;
	}

	/**
	 * The hover card's trigger props minus its button semantics: the appointment opens its sheet on a double click, so it
	 * must not announce a popup or an expanded state. The card is described as a tooltip instead.
	 */
	function cardEvents(props: Record<string, unknown>) {
		const {
			role: _role,
			'aria-haspopup': _popup,
			'aria-expanded': _expanded,
			'aria-controls': _controls,
			...rest
		} = props;
		return rest;
	}

	const now = new Date();
	const nowMinutes = now.getHours() * 60 + now.getMinutes();
	const nowShown = nowMinutes > dayStartMinutes && nowMinutes < dayEndMinutes;

	/** Distance of the pointer from the start of a track, along the time axis. */
	function along(event: MouseEvent, element: HTMLElement) {
		const rect = element.getBoundingClientRect();
		return horizontal ? event.clientX - rect.left : event.clientY - rect.top;
	}

	/** Where an appointment sits on its track: offset and length along time, lane across it. */
	function place(start: number, length: number, lane = 0, lanes = 1) {
		const offset = `${start * pixelsPerMinute}px`;
		const size = `${Math.max(length * pixelsPerMinute - 2, 16)}px`;
		const across = `calc(${(lane / lanes) * 100}% + 2px)`;
		const thickness = `calc(${100 / lanes}% - 4px)`;
		return horizontal
			? { top: across, left: offset, width: size, height: thickness }
			: { top: offset, left: across, width: thickness, height: size };
	}

	function minutesAt(event: MouseEvent | DragEvent, element: HTMLElement) {
		const offset = along(event, element);
		return Math.max(
			dayStartMinutes,
			Math.min(dayEndMinutes - 15, dayStartMinutes + Math.round(offset / pixelsPerMinute / 15) * 15),
		);
	}

	/** The appointment whose edge is being dragged, with its new times in minutes of the day. */
	let resizing = $state<{ id: string; start: number; end: number } | null>(null);
	let resize: {
		appointment: Appointment;
		column: GridColumn;
		edge: 'start' | 'end';
		element: HTMLElement;
		pointerId: number;
	} | null = null;
	let swallowClick = false;
	const step = 15;

	function minutesOf(timestamp: string) {
		const date = new Date(timestamp);
		return date.getHours() * 60 + date.getMinutes();
	}

	function snapped(event: PointerEvent, element: HTMLElement) {
		const offset = along(event, element);
		return dayStartMinutes + Math.round(offset / pixelsPerMinute / step) * step;
	}

	function startResize(event: PointerEvent, appointment: Appointment, column: GridColumn, edge: 'start' | 'end') {
		if (!editable || event.button !== 0) return;
		// Stops the native drag of the appointment and the click that would open it.
		event.preventDefault();
		event.stopPropagation();
		const handle = event.currentTarget as HTMLElement;
		const element = handle.closest<HTMLElement>('[data-grid-column]');
		if (!element) return;
		handle.setPointerCapture(event.pointerId);
		peek = null;
		resize = { appointment, column, edge, element, pointerId: event.pointerId };
		resizing = { id: appointment.id, start: minutesOf(appointment.start), end: minutesOf(appointment.end) };
	}

	function moveResize(event: PointerEvent) {
		if (!resize || !resizing || event.pointerId !== resize.pointerId) return;
		const minutes = snapped(event, resize.element);
		resizing =
			resize.edge === 'start'
				? { ...resizing, start: Math.max(dayStartMinutes, Math.min(minutes, resizing.end - step)) }
				: { ...resizing, end: Math.min(dayEndMinutes, Math.max(minutes, resizing.start + step)) };
	}

	function endResize(event: PointerEvent | null, cancel = false) {
		if (!resize || (event && event.pointerId !== resize.pointerId)) return;
		const { appointment, column } = resize;
		const times = resizing;
		resize = null;
		resizing = null;
		swallowClick = true;
		setTimeout(() => (swallowClick = false), 0);
		if (cancel || !times) return;
		handlers.resize(appointment, {
			start: atTime(column.date, minutesToTime(times.start)),
			end: atTime(column.date, minutesToTime(times.end)),
		});
	}

	/** Keyboard alternative: Alt + arrows along the time axis move the start, with Shift the end, in 15 minutes. */
	const earlierKey = $derived(horizontal ? 'ArrowLeft' : 'ArrowUp');
	const laterKey = $derived(horizontal ? 'ArrowRight' : 'ArrowDown');
	function onAppointmentKey(event: KeyboardEvent, appointment: Appointment, column: GridColumn) {
		if (event.key === 'Escape' && selectedId === appointment.id) selectedId = null;
		if (!editable || !event.altKey || (event.key !== earlierKey && event.key !== laterKey)) return;
		event.preventDefault();
		const delta = event.key === earlierKey ? -step : step;
		let start = minutesOf(appointment.start);
		let end = minutesOf(appointment.end);
		if (event.shiftKey) end = Math.min(dayEndMinutes, Math.max(start + step, end + delta));
		else start = Math.max(dayStartMinutes, Math.min(end - step, start + delta));
		handlers.resize(appointment, {
			start: atTime(column.date, minutesToTime(start)),
			end: atTime(column.date, minutesToTime(end)),
		});
	}

	function onSlotClick(event: MouseEvent, column: GridColumn) {
		if (event.target !== event.currentTarget) return;
		const action = slotPress(event, selectedId !== null);
		if (action === 'clear') selectedId = null;
		else if (action === 'create' && editable)
			handlers.create(column.date, minutesAt(event, event.currentTarget as HTMLElement), column.assigneeId);
	}

	function onAppointmentClick(event: MouseEvent, appointment: Appointment) {
		peek = null;
		if (swallowClick) return;
		const action = appointmentPress(event, selectedId === appointment.id, true);
		if (action === 'open') handlers.open(appointment);
		else selectedId = appointment.id;
		if (action === 'peek') touchPeek = appointment;
	}

	function openPeeked() {
		const appointment = touchPeek;
		touchPeek = null;
		if (appointment) handlers.open(appointment);
	}

	/**
	 * Two fingers spread or pinch the time axis, as Ctrl + wheel does with a mouse; the time between them stays put. The
	 * frame leaves only panning to the browser (`touch-action`), so the page itself does not zoom.
	 */
	$effect(() => {
		let pinch: { distance: number; base: number } | null = null;
		const spread = (touches: TouchList) =>
			Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
		const middle = (touches: TouchList) =>
			horizontal ? (touches[0].clientX + touches[1].clientX) / 2 : (touches[0].clientY + touches[1].clientY) / 2;
		function onStart(event: TouchEvent) {
			if (event.touches.length === 2) pinch = { distance: spread(event.touches), base: zoom.of(axis) };
		}
		function onMove(event: TouchEvent) {
			if (!pinch || event.touches.length !== 2 || pinch.distance === 0) return;
			event.preventDefault();
			const { base, distance } = pinch;
			const ratio = spread(event.touches) / distance;
			void zoomAround(middle(event.touches), () => zoom.pinch(axis, base, ratio));
		}
		function onEnd(event: TouchEvent) {
			if (event.touches.length < 2) pinch = null;
		}
		const onPointer = (event: PointerEvent) => (touched = event.pointerType === 'touch');
		const onKey = () => (touched = false);
		frame.addEventListener('pointerdown', onPointer, { capture: true });
		frame.addEventListener('keydown', onKey, { capture: true });
		frame.addEventListener('touchstart', onStart, { passive: true });
		frame.addEventListener('touchmove', onMove, { passive: false });
		frame.addEventListener('touchend', onEnd);
		frame.addEventListener('touchcancel', onEnd);
		return () => {
			frame.removeEventListener('pointerdown', onPointer, { capture: true });
			frame.removeEventListener('keydown', onKey, { capture: true });
			frame.removeEventListener('touchstart', onStart);
			frame.removeEventListener('touchmove', onMove);
			frame.removeEventListener('touchend', onEnd);
			frame.removeEventListener('touchcancel', onEnd);
		};
	});

	function onDragOver(event: DragEvent, column: GridColumn) {
		if (!dragging) return;
		event.preventDefault();
		hover = { key: column.key, minutes: snap(minutesAt(event, event.currentTarget as HTMLElement), dragging) };
	}

	function onDrop(event: DragEvent, column: GridColumn) {
		event.preventDefault();
		if (dragging)
			handlers.drop(
				dragging,
				column.date,
				snap(minutesAt(event, event.currentTarget as HTMLElement), dragging),
				column.assigneeId,
			);
		dragging = null;
		hover = null;
	}

	function label(minutes: number) {
		return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
	}
</script>

<svelte:window
	onpointermove={moveResize}
	onpointerup={(event) => endResize(event)}
	onpointercancel={(event) => endResize(event, true)}
	onkeydown={(event) => event.key === 'Escape' && resize && endResize(null, true)}
/>

{#snippet columnLabel(column: GridColumn)}
	{#if view.head}{@render view.head(column, labelWidth)}{:else}{@render defaultLabel(column)}{/if}
	{#if view.allDay}<div class="mt-1">{@render view.allDay(column)}</div>{/if}
{/snippet}

{#snippet defaultLabel(column: GridColumn)}
	{#if column.hide}
		<!-- Shown on hover and keyboard focus; always on touch screens, which cannot hover. -->
		<button
			type="button"
			class="text-muted-foreground hover:text-foreground hover:bg-accent absolute end-1 top-1 grid size-8 place-items-center rounded-md border pointer-coarse:size-11 opacity-0 transition-opacity group-hover/head:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
			aria-label={column.hide.label}
			title={column.hide.label}
			onclick={column.hide.run}
		>
			<EyeOff class="size-3.5" />
		</button>
	{/if}
	{#if column.day}
		<p class="grid justify-items-center gap-0.5 leading-none">
			<span
				class="text-[11px] font-medium {column.highlight ? 'text-primary' : 'text-muted-foreground'}"
				aria-hidden="true"
			>
				{column.day.weekday}
			</span>
			<span
				class="grid size-7 place-items-center rounded-full text-[15px] font-semibold tabular-nums {column.highlight
					? 'bg-primary text-primary-foreground'
					: 'text-foreground'}"
				aria-hidden="true"
			>
				{column.day.number}
			</span>
			<span class="sr-only">{column.label}</span>
		</p>
	{:else if column.href}
		<a class="block truncate hover:underline" href={column.href}>{column.label}</a>
	{:else}
		<p class="truncate">{column.label}</p>
	{/if}
	{#if column.sublabel}<p class="text-muted-foreground truncate text-xs font-normal">{column.sublabel}</p>{/if}
{/snippet}

{#snippet track(column: GridColumn)}
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<div
		data-grid-column
		class="relative {horizontal ? 'border-t' : 'border-l'} {editable ? 'cursor-copy' : ''}"
		style:height={horizontal ? `${column.size ?? 64}px` : `${range * pixelsPerMinute}px`}
		style:width={horizontal ? `${range * pixelsPerMinute}px` : undefined}
		style:background-image="repeating-linear-gradient(to {horizontal ? 'right' : 'bottom'}, var(--border) 0,
		var(--border) 1px, transparent 1px, transparent {60 * pixelsPerMinute}px)"
		role="grid"
		tabindex="-1"
		aria-label={workspace.t('ui.ws.calendar.column', { label: `${column.label} ${column.sublabel ?? ''}`.trim() })}
		onclick={(event) => onSlotClick(event, column)}
		ondragover={(event) => onDragOver(event, column)}
		ondragleave={() => (hover = null)}
		ondrop={(event) => onDrop(event, column)}
	>
		{#each (column.bands ?? []).filter((b) => b.to > dayStartMinutes && b.from < dayEndMinutes) as b ([b.from, b.to, b.closed, b.label].join('/'))}
			{@const pos = place(
				Math.max(dayStartMinutes, b.from) - dayStartMinutes,
				Math.min(dayEndMinutes, b.to) - Math.max(dayStartMinutes, b.from),
			)}
			<div
				class="pointer-events-none absolute overflow-hidden text-[10px] {b.closed
					? 'bg-muted/85 text-muted-foreground'
					: 'bg-emerald-500/5'} {horizontal ? 'inset-y-0' : 'inset-x-0'}"
				style:top={horizontal ? undefined : pos.top}
				style:left={horizontal ? pos.left : undefined}
				style:width={horizontal ? pos.width : undefined}
				style:height={horizontal ? undefined : pos.height}
				title={b.label}
			>
				{#if b.closed}{b.label}{:else}<span class="sr-only">{b.label}</span>{/if}
			</div>
		{/each}
		{#if (column.highlight || column.now) && nowShown}
			<div
				class="bg-primary pointer-events-none absolute z-[5] {horizontal ? 'inset-y-0 w-px' : 'inset-x-0 h-px'}"
				style:top={horizontal ? undefined : `${(nowMinutes - dayStartMinutes) * pixelsPerMinute}px`}
				style:left={horizontal ? `${(nowMinutes - dayStartMinutes) * pixelsPerMinute}px` : undefined}
			></div>
		{/if}
		{#if arrival && arrival.date === column.date && arrival.to > dayStartMinutes && arrival.from < dayEndMinutes}
			{@const band = place(
				Math.max(arrival.from, dayStartMinutes) - dayStartMinutes,
				Math.min(arrival.to, dayEndMinutes) - Math.max(arrival.from, dayStartMinutes),
			)}
			<!-- The client's arrival window: a drop lands inside it. -->
			<div
				data-arrival-window
				class="arrival-window pointer-events-none absolute z-[2] border-emerald-500/70 {horizontal
					? 'inset-y-0 border-x border-dashed'
					: 'inset-x-0 border-y border-dashed'}"
				style:top={horizontal ? undefined : band.top}
				style:height={horizontal ? undefined : band.height}
				style:left={horizontal ? band.left : undefined}
				style:width={horizontal ? band.width : undefined}
			></div>
			{#if labelled === column.key}
				<!-- Above the appointments, so it stays readable where they overlap the window. -->
				<span
					data-arrival-label
					class="pointer-events-none absolute z-[8] rounded border border-emerald-600 bg-white px-1 text-[10px] font-semibold whitespace-nowrap text-emerald-800 shadow-xs dark:bg-zinc-900 dark:text-emerald-300"
					style:top={horizontal ? '2px' : `calc(${band.top} + 2px)`}
					style:left={horizontal ? `calc(${band.left} + 2px)` : '2px'}
				>
					{arrival.text}
				</span>
			{/if}
		{/if}
		{#if hover?.key === column.key && dragging}
			{@const box = place(
				hover.minutes - dayStartMinutes,
				(new Date(dragging.end).getTime() - new Date(dragging.start).getTime()) / 60000,
			)}
			<div
				class="border-primary bg-primary/10 pointer-events-none absolute z-[4] rounded-md border-2 border-dashed px-1 text-[11px]"
				style:top={box.top}
				style:left={box.left}
				style:width={box.width}
				style:height={box.height}
			>
				{label(hover.minutes)}
			</div>
		{/if}
		{#each layoutDay(column.appointments, dayStartMinutes, dayEndMinutes) as item (item.appointment.id)}
			{@const appointment = item.appointment}
			{@const color = handlers.color(appointment)}
			{@const live = resizing?.id === appointment.id ? resizing : null}
			{@const mark = handlers.mark?.(appointment) ?? null}
			{@const short = handlers.short?.(appointment) ?? null}
			<!-- The block's own ink: its colour darkened (lightened in dark mode) towards the text, so it stays legible. -->
			{@const ink = `color-mix(in oklab, ${color} 72%, var(--foreground))`}
			{@const box = place(
				live ? live.start - dayStartMinutes : item.top,
				live ? live.end - live.start : item.height,
				item.lane,
				item.lanes,
			)}
			<HoverCard.Root
				bind:open={() => peek === appointment.id, (open) => setPeek(appointment.id, open)}
				openDelay={500}
				closeDelay={100}
			>
				<HoverCard.Trigger>
					{#snippet child({ props })}
						<button
							{...cardEvents(props)}
							aria-describedby={peek === appointment.id ? `peek-${appointment.id}` : undefined}
							aria-current={selectedId === appointment.id ? true : undefined}
							type="button"
							draggable={editable && !live}
							ondragstart={(event) => {
								peek = null;
								pointed = null;
								dragging = appointment;
								event.dataTransfer?.setData('text/plain', appointment.id);
							}}
							ondragend={() => {
								dragging = null;
								hover = null;
							}}
							onmouseenter={() => (pointed = appointment)}
							onmouseleave={() => (pointed = null)}
							onclick={(event) => onAppointmentClick(event, appointment)}
							onkeydown={(event) => onAppointmentKey(event, appointment, column)}
							aria-keyshortcuts={editable
								? `Alt+${earlierKey} Alt+${laterKey} Alt+Shift+${earlierKey} Alt+Shift+${laterKey}`
								: undefined}
							class="group/appointment absolute z-[3] overflow-hidden rounded-md text-left leading-tight shadow-xs transition-opacity hover:z-[6] hover:shadow-md focus-visible:z-[6] {density ===
							'comfort'
								? 'px-2 py-1 text-xs'
								: 'px-1.5 py-0.5 text-[11px]'} {appointment.assigneeId === null
								? 'border border-l-[3px] border-dashed'
								: 'border-l-[3px]'} {appointment.status === 'cancelled'
								? 'line-through opacity-50'
								: ''} {dragging?.id === appointment.id ? 'opacity-40' : ''} {live
								? 'z-[7] shadow-md ring-2 ring-[var(--ring)]'
								: ''} {selectedId === appointment.id ? 'ring-primary z-[6] ring-2' : ''}"
							style:top={box.top}
							style:left={box.left}
							style:width={box.width}
							style:height={box.height}
							style:border-color={color}
							style:background-color="color-mix(in oklab, {color} 12%, var(--background))"
							aria-label="{workspace.i18n.time(appointment.start)}–{workspace.i18n.time(
								appointment.end,
							)} {handlers.label?.(appointment) ?? appointment.title}{handlers.detail?.(appointment)
								? `, ${handlers.detail(appointment)}`
								: ''}{mark ? ` (${mark})` : ''}"
						>
							{#if mark}<span
									class="absolute end-1 top-1 size-1.5 rounded-full bg-amber-500"
									title={mark}
									aria-hidden="true"
								></span>{/if}
							<!--
								The start in the block's ink with the assignee's initials (or «Offen») beside it, then the name and a
								quiet detail; compact keeps it to one line. The rest is in the info card.
							-->
							{#if density === 'compact'}
								<span class="flex min-w-0 items-baseline gap-1 {mark ? 'pe-2.5' : ''}">
									<span class="min-w-0 truncate font-semibold tabular-nums" style:color={ink}>
										{workspace.i18n.time(appointment.start)}
									</span>
									<span class="min-w-0 truncate font-medium">{handlers.label?.(appointment) ?? appointment.title}</span>
									{#if short}<span class="ms-auto shrink-0 text-[10px] font-semibold" style:color={ink}>
											{short}
										</span>{/if}
								</span>
							{:else}
								<span class="flex min-w-0 items-baseline justify-between gap-1 {mark ? 'pe-2.5' : ''}">
									<span class="min-w-0 truncate font-semibold tabular-nums" style:color={ink}>
										{workspace.i18n.time(appointment.start)}
									</span>
									{#if short}<span class="truncate text-[10px] font-semibold tracking-wide" style:color={ink}>
											{short}
										</span>{/if}
								</span>
								<span class="block truncate font-semibold">{handlers.label?.(appointment) ?? appointment.title}</span>
								{#if !live && handlers.detail?.(appointment)}
									<span class="text-muted-foreground block truncate">{handlers.detail(appointment)}</span>
								{/if}
							{/if}
							{#if live}
								<span class="block truncate font-medium tabular-nums">{label(live.start)}–{label(live.end)}</span>
							{/if}
							{#if editable && appointment.status !== 'cancelled'}
								{#each ['start', 'end'] as const as edge (edge)}
									<span
										aria-hidden="true"
										class="handle absolute flex touch-none items-center justify-center opacity-0 group-hover/appointment:opacity-100 group-focus-visible/appointment:opacity-100 {selectedId ===
											appointment.id || live
											? 'opacity-100'
											: '[@media(hover:none)]:pointer-events-none'} {horizontal
											? `inset-y-0 w-2 cursor-ew-resize ${edge === 'start' ? 'left-0' : 'right-0'}`
											: `inset-x-0 h-2 cursor-ns-resize ${edge === 'start' ? 'top-0' : 'bottom-0'}`} {live
											? 'opacity-100'
											: ''}"
										onpointerdown={(event) => startResize(event, appointment, column, edge)}
									>
										<span class="rounded-full bg-current opacity-40 {horizontal ? 'h-6 w-1' : 'mt-0.5 h-1 w-6'}"></span>
									</span>
								{/each}
							{/if}
						</button>
					{/snippet}
				</HoverCard.Trigger>
				<HoverCard.Content
					id="peek-{appointment.id}"
					role="tooltip"
					side={horizontal ? 'bottom' : 'right'}
					align="start"
				>
					<AppointmentPeek {appointment} {color} {handlers} />
				</HoverCard.Content>
			</HoverCard.Root>
		{/each}
	</div>
{/snippet}

{#if !view.zoom}<div class="mb-1 flex items-center justify-end gap-1">
		<button
			type="button"
			class="text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring grid size-8 place-items-center rounded-md border pointer-coarse:size-11 outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-40"
			aria-label={workspace.t('ui.ws.calendar.zoom_out')}
			title={workspace.t('ui.ws.calendar.zoom_out')}
			disabled={!zoomed}
			onclick={() => stepZoom(-1)}
		>
			<Minus class="size-4" aria-hidden="true" />
		</button>
		<button
			type="button"
			class="text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring grid size-8 place-items-center rounded-md border pointer-coarse:size-11 outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-40"
			aria-label={workspace.t('ui.ws.calendar.zoom_in')}
			title={workspace.t('ui.ws.calendar.zoom_in')}
			disabled={zoom.of(axis) >= maxZoom}
			onclick={() => stepZoom(1)}
		>
			<Plus class="size-4" aria-hidden="true" />
		</button>
	</div>{/if}

<!--
	Reserves room below for the hint line and the page padding. Zoomed in, the grid scrolls inside the window's height
	so the day and person headers stay in view.
-->
<div
	bind:this={frame}
	data-reserve="64"
	data-zoom={zoom.of(axis)}
	class="rounded-xl border {zoomed && !horizontal ? 'overflow-auto overscroll-contain' : 'overflow-x-auto'}"
	style:max-height={zoomed && !horizontal ? `${Math.max(320, available)}px` : undefined}
	style:touch-action="pan-x pan-y"
>
	{#if horizontal}
		<div
			id="{gridId}-rows"
			class="grid w-max min-w-full"
			style:grid-template-columns="{labelWidth}px {range * pixelsPerMinute}px"
			bind:clientHeight={rowsHeight}
		>
			<div class="bg-background sticky left-0 z-[11] flex items-center border-r px-3">
				{@render view.corner?.(labelWidth)}
				{#if view.labelResize}
					<!-- Down the whole label column, kept beside it while the plan scrolls sideways. -->
					<ResizeHandle
						label={view.labelResize.label}
						controls="{gridId}-rows"
						value={labelWidth}
						min={view.labelResize.min}
						max={view.labelResize.max}
						onresize={view.labelResize.onresize}
						oncommit={view.labelResize.oncommit}
						class="print:hidden"
						style="height: {rowsHeight}px"
					/>
				{/if}
			</div>
			<div data-grid-head class="relative {view.corner ? 'h-9' : 'h-7'}">
				{#if nowShown && columns.some((column) => column.highlight || column.now)}
					<span
						class="bg-primary pointer-events-none absolute bottom-0 size-2 -translate-x-1/2 translate-y-1/2 rounded-full"
						style:left="{(nowMinutes - dayStartMinutes) * pixelsPerMinute}px"
						aria-hidden="true"
					></span>
				{/if}
				{#each hours as hour (hour)}
					<span
						class="text-muted-foreground absolute -translate-x-1/2 text-[11px] tabular-nums {view.corner
							? 'top-2.5'
							: 'top-1.5'}"
						style:left="{(hour * 60 - dayStartMinutes) * pixelsPerMinute}px"
					>
						{hour > dayStartMinutes / 60 ? `${hour}:00` : ''}
					</span>
				{/each}
			</div>
			{#each columns as column (column.key)}
				<div
					class="group/head bg-background sticky left-0 z-10 flex flex-col justify-center border-t border-r px-3 text-sm {column.highlight
						? 'text-primary font-semibold'
						: ''}"
				>
					{@render columnLabel(column)}
				</div>
				{@render track(column)}
			{/each}
		</div>
	{:else}
		<div class="grid min-w-0" style:grid-template-columns="3.5rem repeat({columns.length}, minmax(7rem, 1fr))">
			<div class="bg-background sticky top-0 z-10 flex items-stretch border-b">{@render view.corner?.(56)}</div>
			{#each columns as column (column.key)}
				<div
					data-grid-head
					class="group/head bg-background sticky top-0 z-10 border-b border-l px-2 py-2 text-center text-sm {column.highlight &&
					!column.day
						? 'text-primary font-semibold'
						: ''}"
				>
					{@render columnLabel(column)}
				</div>
			{/each}
			<div class="relative" style:height="{range * pixelsPerMinute}px">
				{#each hours as hour (hour)}
					<span
						class="text-muted-foreground absolute right-2 -translate-y-1/2 text-[11px] tabular-nums"
						style:top="{(hour * 60 - dayStartMinutes) * pixelsPerMinute}px"
					>
						{hour > dayStartMinutes / 60 ? `${String(hour).padStart(2, '0')}:00` : ''}
					</span>
				{/each}
			</div>
			{#each columns as column (column.key)}
				{@render track(column)}
			{/each}
		</div>
	{/if}
</div>

<Sheet.Root
	open={touchPeek !== null}
	onOpenChange={(open) => {
		if (!open) touchPeek = null;
	}}
>
	<Sheet.Content
		side="bottom"
		class="max-h-[85dvh] overflow-y-auto px-4 pt-6 pb-[calc(1rem+env(safe-area-inset-bottom))]"
		aria-labelledby="{gridId}-peek-title"
	>
		{#if touchPeek}
			<div class="text-sm">
				<AppointmentPeek
					appointment={touchPeek}
					color={handlers.color(touchPeek)}
					{handlers}
					titleId="{gridId}-peek-title"
					hint={false}
				/>
			</div>
			<Button class="mt-4 min-h-11 w-full" onclick={openPeeked}>{workspace.t('ui.ws.calendar.peek.open')}</Button>
		{/if}
	</Sheet.Content>
</Sheet.Root>

<style>
	/* The arrival window: hatched, so it reads as a band to aim for and not as an appointment. */
	.arrival-window {
		background-image: repeating-linear-gradient(-45deg, rgb(16 185 129 / 0.16) 0 4px, rgb(16 185 129 / 0.04) 4px 9px);
	}
</style>
