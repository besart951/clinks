import type { Appointment } from '@clinks/domain/appointments';
import type { CalendarDate } from '@clinks/domain/records';
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { dayStartMinutes, GridScale } from '../src/lib/features/calendar/grid-scale.svelte.ts';
import type { GridColumn, GridHandlers } from '../src/lib/features/calendar/grid-types.ts';
import { GridSelection, TimeGridModel } from '../src/lib/features/calendar/time-grid.svelte.ts';
import { TimeZoom } from '../src/lib/features/calendar/zoom.svelte.ts';

const preferences = {
	read: <T>(_key: string, fallback: T) => fallback,
	write: () => undefined,
	remove: () => undefined,
};

function scale(axis: 'vertical' | 'horizontal' = 'vertical') {
	const zoom = new TimeZoom(preferences);
	const grid = new GridScale(() => ({ axis, zoom }));
	grid.available = 44 + 780 * 2;
	grid.width = 1200;
	return grid;
}

describe('grid scale', () => {
	it('aligns whole week columns after scrolling past an odd number of days', () => {
		const grid = scale();
		for (const [width, visible] of [
			[349, 2],
			[441, 3],
			[622, 5],
		] as const) {
			grid.width = width;
			const layout = grid.weekColumns(7);
			assert.equal(layout.visibleDays, visible);
			const day = (width - layout.clock) / visible;
			assert.ok(Number.isInteger(day) && day >= 112);
			assert.equal(layout.width, layout.clock + 7 * day);
		}
		grid.width = 900;
		assert.deepEqual(grid.weekColumns(7), { visibleDays: 7, clock: 56, width: undefined });
	});

	it('fits the day into the space it measured, at least at a readable minimum', () => {
		const grid = scale();
		assert.equal(grid.pixelsPerMinute, 2);
		grid.available = 100;
		assert.equal(grid.pixelsPerMinute, 0.9);
	});

	it('places a block along the time axis and in its lane across it', () => {
		const vertical = scale();
		assert.deepEqual(vertical.place(60, 30, 1, 2), {
			top: '120px',
			left: 'calc(50% + 2px)',
			width: 'calc(50% - 4px)',
			height: '58px',
		});
		const horizontal = scale('horizontal');
		assert.equal(horizontal.place(60, 30).left, `${60 * horizontal.pixelsPerMinute}px`);
		assert.equal(horizontal.earlierKey, 'ArrowLeft');
	});

	it('cuts a span to the hours shown and drops one outside them', () => {
		const grid = scale();
		assert.equal(grid.span(6 * 60, 8 * 60)?.top, '0px');
		assert.equal(grid.span(20 * 60, 21 * 60), null);
	});
});

describe('time grid model', () => {
	const date = '2026-11-23' as CalendarDate;
	const visit = {
		id: 'a',
		start: `${date}T08:00:00`,
		end: `${date}T09:00:00`,
		arrivalWindow: { from: '07:30', to: '09:30' },
	} as Appointment;
	const columns: GridColumn[] = [
		{ key: 'one', label: 'One', date, appointments: [] },
		{ key: 'two', label: 'Two', date, appointments: [] },
	];

	function model(editable = true) {
		const resized: { start: string; end: string }[] = [];
		const handlers = { resize: (_: Appointment, times: { start: string; end: string }) => resized.push(times) };
		const selection = new GridSelection();
		const grid = new TimeGridModel(
			() => ({ columns, handlers: handlers as unknown as GridHandlers, selection, view: { editable } }),
			preferences,
		);
		return { grid, selection, resized };
	}

	it('shows the arrival window of the dragged visit, else of the one pointed at, on the first column of its day', () => {
		const { grid, selection } = model();
		assert.equal(grid.arrival, null);
		selection.focus = visit;
		assert.deepEqual(grid.arrival, { date, from: 7 * 60 + 30, to: 9 * 60 + 30, window: '07:30–09:30' });
		assert.equal(grid.labelled, 'one');
		grid.hover = { key: 'two', minutes: 8 * 60 };
		assert.equal(grid.labelled, 'two');
	});

	it('moves the start with Alt + arrow and the end with Shift, by 15 minutes, only where editable', () => {
		const { grid, resized } = model();
		const key = (key: string, shiftKey = false) =>
			({ key, altKey: true, shiftKey, preventDefault() {} }) as KeyboardEvent;
		grid.appointmentKey(key('ArrowUp'), visit, columns[0]);
		grid.appointmentKey(key('ArrowDown', true), visit, columns[0]);
		assert.deepEqual(
			resized.map((times) => [times.start, times.end].map((at) => new Date(at).toTimeString().slice(0, 5))),
			[
				['07:45', '09:00'],
				['08:00', '09:15'],
			],
		);
		const reader = model(false);
		reader.grid.appointmentKey(key('ArrowUp'), visit, columns[0]);
		assert.equal(reader.resized.length, 0);
	});

	it('drops a visit where it is let go, also outside its arrival window, and says when it is outside', () => {
		const dropped: number[] = [];
		const selection = new GridSelection();
		const handlers = { drop: (_: Appointment, _date: CalendarDate, minutes: number) => dropped.push(minutes) };
		const grid = new TimeGridModel(
			() => ({ columns, handlers: handlers as unknown as GridHandlers, selection, view: { editable: true } }),
			preferences,
		);
		grid.scale.available = 44 + 780 * 2;
		const track = { getBoundingClientRect: () => ({ top: 0, left: 0 }) };
		const at = (minutes: number) =>
			({
				clientX: 0,
				clientY: (minutes - dayStartMinutes) * grid.scale.pixelsPerMinute,
				currentTarget: track,
				preventDefault() {},
			}) as unknown as DragEvent;
		selection.dragging = visit;
		grid.dragOver(at(8 * 60 + 15), columns[0]);
		assert.equal(grid.outside, false);
		grid.dragOver(at(11 * 60), columns[0]);
		assert.deepEqual(grid.hover, { key: 'one', minutes: 11 * 60 });
		assert.equal(grid.outside, true);
		grid.drop(at(11 * 60), columns[0]);
		grid.dragStart({ dataTransfer: null } as unknown as DragEvent, visit);
		grid.drop(at(7 * 60), columns[1]);
		assert.deepEqual(dropped, [11 * 60, 7 * 60]);
		assert.equal(grid.outside, false);
	});

	it('keeps the info card shut while something is dragged', () => {
		const { grid, selection } = model();
		grid.setPeek('a', true);
		assert.equal(grid.peek, 'a');
		grid.setPeek('a', false);
		selection.dragging = visit;
		grid.setPeek('a', true);
		assert.equal(grid.peek, null);
	});
});

describe('appointment edge edits', () => {
	const date = '2026-11-23';
	const original = { id: 'a', revision: 2, start: date + 'T08:00:00', end: date + 'T09:00:00' } as Appointment;
	function drag() {
		const saved: Pick<Appointment, 'start' | 'end'>[] = [];
		const column: GridColumn = { key: 'team', date, label: 'Team', appointments: [{ ...original }] };
		const view = { editable: true };
		const handlers = { resize: (_: Appointment, times: (typeof saved)[number]) => saved.push(times) };
		const selection = new GridSelection();
		const grid = new TimeGridModel(
			() => ({ columns: [column], handlers: handlers as unknown as GridHandlers, selection, view }),
			preferences,
		);
		grid.scale.available = 44 + 780 * 2;
		const track = { getBoundingClientRect: () => ({ top: 0, left: 0 }) };
		let captured: number | undefined;
		const handle = {
			closest: () => track,
			setPointerCapture: (pointer: number) => {
				captured = pointer;
			},
			hasPointerCapture: (pointer: number) => captured === pointer,
			releasePointerCapture: () => {
				captured = undefined;
			},
		};
		function at(minutes: number, id = 4) {
			return {
				clientX: 0,
				clientY: (minutes - dayStartMinutes) * grid.scale.pixelsPerMinute,
				currentTarget: handle,
				pointerId: id,
				button: 0,
				isPrimary: true,
				preventDefault() {},
				stopPropagation() {},
			} as unknown as PointerEvent;
		}
		const start = () => grid.resize.begin(at(539), column.appointments[0], column, 'end');
		return { grid, column, saved, view, at, start, captured: () => captured };
	}

	it('uses the release position even without a last pointermove and keeps the unedited instant', () => {
		const { grid, start, at, saved } = drag();
		start();
		grid.resize.finish(at(569));
		assert.equal(saved.length, 1);
		assert.equal(new Date(saved[0].end).toTimeString().slice(0, 5), '09:30');
		assert.equal(saved[0].start, original.start);
	});
	it('tracks one pointer, ignores a second press, and clears capture on Escape', () => {
		const { grid, column, at, start, saved, captured } = drag();
		start();
		grid.resize.begin(at(480, 7), column.appointments[0], column, 'start');
		grid.resize.finish(at(465, 7));
		assert.equal(captured(), 4);
		assert.ok(grid.resize.preview);
		grid.resize.cancel();
		assert.equal(captured(), undefined);
		grid.resize.finish(at(569));
		assert.equal(saved.length, 0);
	});
	it('makes no write for an unchanged time, revoked rights or a replaced appointment', () => {
		for (const reason of ['click', 'revoked', 'updated', 'removed', 'cancelled']) {
			const { grid, start, view, column, at, saved } = drag();
			start();
			if (reason === 'revoked') view.editable = false;
			if (reason === 'updated') column.appointments[0] = { ...original, revision: 3 };
			if (reason === 'removed') column.appointments = [];
			if (reason === 'cancelled') column.appointments[0] = { ...original, status: 'cancelled' };
			const release = at(reason === 'click' ? 539 : 569);
			grid.resize.move(release);
			grid.resize.finish(release);
			assert.equal(saved.length, 0, reason);
			assert.equal(grid.resize.preview, null);
		}
	});
	it('retains the following date when a keyboard edit moves only the start', () => {
		const { grid, column, saved, view } = drag();
		Object.assign(view, { fullDay: true });
		const appointment = { ...original, start: date + 'T23:15:00', end: '2026-11-24T00:45:00' };
		const key = { key: 'ArrowUp', altKey: true, preventDefault() {} } as KeyboardEvent;
		grid.appointmentKey(key, appointment, column);
		assert.equal(saved[0].end, appointment.end);
		assert.equal(new Date(saved[0].start).toTimeString().slice(0, 5), '23:10');
		grid.appointmentKey(key, { ...appointment, status: 'cancelled' }, column);
		assert.equal(saved.length, 1);
	});
});
