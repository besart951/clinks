import type { UserId } from '@clinks/domain/ids';
import type { Appointment } from '@clinks/domain/appointments';
import type { CalendarDate } from '@clinks/domain/records';
import type { Snippet } from 'svelte';
import type { CalendarBand } from '#lib/features/booking/calendar-availability.svelte';
import type { Density, TimeZoom } from './zoom.svelte';

/** Vertical: time runs down, one column per person or day. Horizontal: time runs right, one row each. */
export type TimeAxis = 'vertical' | 'horizontal';

/** One person or day of a time grid: a column (vertical) or a row (horizontal). */
export interface GridColumn {
	key: string;
	bands?: CalendarBand[];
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

/** A new assignment checks capacity. A manual move or release previews the actual resulting time. */
export type GridPreview = {
	appointment: Appointment;
	minutes: number;
	label: string;
	timing: string;
} & (
	| { kind: 'place'; target: number; placement: import('@clinks/domain/tour-slots').Placement | null }
	| { kind: 'move' | 'release'; outside: boolean }
);

/** What a page does with the grid's appointments, and how it names and colours them. */
export interface GridHandlers {
	canMove?(appointment: Appointment): boolean;
	arrival?(appointment: Appointment): Appointment['arrivalWindow'];
	preview?(appointment: Appointment, minutes: number, userId: UserId | null): GridPreview | null;
	open(appointment: Appointment): void;
	create(date: CalendarDate, minutes: number, assigneeId: UserId | null | undefined): void;
	drop(
		appointment: Appointment,
		date: CalendarDate,
		minutes: number,
		assigneeId: UserId | null | undefined,
		preview?: GridPreview | null,
	): void;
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

/** How a page lays out and dresses the grid, and what it allows; everything optional. */
export interface GridView {
	fullDay?: boolean;
	/** Vertical by default. */
	axis?: TimeAxis;
	/** Appointments can be created, moved and resized here. */
	editable?: boolean;
	/** A zoom the page shares with its own controls (the density, «⋯»); the grid then shows none of its own. */
	zoom?: TimeZoom;
	/** Fills the top-left cell, e.g. the week or the day and its planned hours; gets the label width. */
	corner?: Snippet<[number]>;
	/** How much a block shows: one line (`compact`), or start, name and detail (`standard`, `comfort`). */
	density?: Density;
	/** Replaces the row label (horizontal) or column head (vertical); gets the label width it has (horizontal). */
	head?: Snippet<[GridColumn, number]>;
	/** What a column holds without a time (tasks due that day), under its label. */
	allDay?: Snippet<[GridColumn]>;
	/** Width of the row labels in the horizontal layout, in pixels. */
	labelWidth?: number;
	/** Makes the row labels' width draggable (horizontal layout); the page keeps the width. */
	labelResize?: { label: string; min: number; max: number; onresize(width: number): void; oncommit(): void };
}
