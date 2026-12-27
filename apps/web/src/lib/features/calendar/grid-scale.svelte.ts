import { tick } from 'svelte';
import { dayEndMinutes, dayStartMinutes } from './calendar.svelte';
import type { TimeAxis } from './grid-types';
import type { TimeZoom } from './zoom.svelte';

type PointerPosition = Pick<MouseEvent, 'clientX' | 'clientY'>;

/** Moves, drops and resizes snap to this many minutes. */
export const gridStep = 15;

/** «08:30» for a minute of the day. */
export function clock(minutes: number) {
	return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** Where a block sits on its track: offset and length along the time axis, its lane across it. */
export interface Placement {
	top: string;
	left: string;
	width: string;
	height: string;
}

interface ScaleInput {
	fullDay?: boolean;
	axis: TimeAxis;
	zoom: TimeZoom;
	/** The row labels' width the page asks for (horizontal layout). */
	labelWidth?: number;
}

/**
 * How a time grid maps minutes to pixels. The day fills the space the grid measures, never below a readable minimum,
 * then stretches by the zoom (Ctrl + wheel, a pinch, the buttons or the page's density). Places blocks along the time
 * axis and reads the time under the pointer.
 */
export class GridScale {
	/** Height the grid may fill (vertical), its head's height and its width; measured by `observe`. */
	available = $state(0);
	header = $state(44);
	width = $state(0);
	#rem = $state(16);
	readonly #input: () => ScaleInput;
	#frame: HTMLElement | null = null;
	/** The current time, fixed when the grid opens; the line shows it only within the day. */
	readonly nowMinutes: number;
	get start() {
		return this.#input().fullDay ? 0 : dayStartMinutes;
	}
	get end() {
		return this.#input().fullDay ? 1440 : dayEndMinutes;
	}
	get step() {
		return this.#input().fullDay ? 5 : gridStep;
	}
	get range() {
		return this.end - this.start;
	}
	readonly hours = $derived(Array.from({ length: this.range / 60 }, (_, i) => this.start / 60 + i));
	get nowShown() {
		return this.nowMinutes > this.start && this.nowMinutes < this.end;
	}

	constructor(input: () => ScaleInput) {
		this.#input = input;
		const now = new Date();
		this.nowMinutes = now.getHours() * 60 + now.getMinutes();
	}

	get axis() {
		return this.#input().axis;
	}
	get horizontal() {
		return this.axis === 'horizontal';
	}
	get zoom() {
		return this.#input().zoom;
	}
	get zoomed() {
		return this.zoom.of(this.axis) > 1;
	}
	/** Keep each scroll step a whole pixel. A spare pixel in the clock never clips the last day. */
	weekColumns(days: number) {
		const clock = Math.ceil(3.5 * this.#rem);
		const minimum = Math.ceil(7 * this.#rem);
		const available = this.width - clock;
		const visibleDays = Math.max(1, Math.min(days, Math.floor(available / minimum)));
		if (days <= visibleDays || available < minimum) return { visibleDays, clock, width: undefined };

		const day = Math.floor(available / visibleDays);
		const remainder = available % visibleDays;
		return { visibleDays, clock: clock + remainder, width: clock + remainder + days * day };
	}

	/** Width of the row labels in the horizontal layout; narrower on a phone. */
	get labelWidth() {
		const asked = this.#input().labelWidth ?? 160;
		return this.width > 0 && this.width < 640 ? Math.min(asked, 128) : asked;
	}
	/** Moving a block earlier or later with the keyboard follows the axis. */
	get earlierKey() {
		return this.horizontal ? 'ArrowLeft' : 'ArrowUp';
	}
	get laterKey() {
		return this.horizontal ? 'ArrowRight' : 'ArrowDown';
	}

	/**
	 * Fits the day into the window, then stretched by the zoom. Never smaller than a minimum, so short appointments
	 * stay readable; on a phone a half-hour visit needs room for two lines it can be tapped on.
	 */
	readonly pixelsPerMinute = $derived.by(() => {
		// A 30-minute visit needs 34 px after the gutter for its starting time and initials.
		const minimum = this.horizontal
			? 1.2
			: this.#input().fullDay
				? 0.7
				: this.width > 0 && this.width < 640
					? 1.5
					: 0.9;
		const fitted = this.horizontal
			? (this.width - this.labelWidth) / this.range
			: (this.available - this.header) / this.range;
		return Math.max(minimum, fitted) * this.zoom.of(this.axis);
	});
	/** Length of the whole day along the time axis. */
	get length() {
		return this.range * this.pixelsPerMinute;
	}
	/** Offset of a minute of the day along the time axis. */
	offset(minutes: number) {
		return (minutes - this.start) * this.pixelsPerMinute;
	}

	/** Where a block sits on its track: `start` and `length` in minutes from the day's start, then its lane. */
	place(start: number, length: number, lane = 0, lanes = 1): Placement {
		const offset = `${start * this.pixelsPerMinute}px`;
		const size = `${Math.max(length * this.pixelsPerMinute - 2, 16)}px`;
		const across = `calc(${(lane / lanes) * 100}% + 2px)`;
		const thickness = `calc(${100 / lanes}% - 4px)`;
		return this.horizontal
			? { top: across, left: offset, width: size, height: thickness }
			: { top: offset, left: across, width: thickness, height: size };
	}

	/** Places a span of minutes of the day, cut to the hours the grid shows; null when it lies outside them. */
	span(from: number, to: number): Placement | null {
		if (to <= this.start || from >= this.end) return null;
		const start = Math.max(this.start, from);
		return this.place(start - this.start, Math.min(this.end, to) - start);
	}

	/** Distance of the pointer from the start of a track, along the time axis. */
	#along(event: PointerPosition, track: HTMLElement) {
		const rect = track.getBoundingClientRect();
		return this.horizontal ? event.clientX - rect.left : event.clientY - rect.top;
	}

	/** The minute of the day under the pointer, snapped to the step (unbounded, for resizing). */
	snapped(event: PointerPosition, track: HTMLElement, step = this.step) {
		return this.start + Math.round(this.#along(event, track) / this.pixelsPerMinute / step) * step;
	}

	/** The start under the pointer for a new or dropped appointment, kept inside the day. */
	minutesAt(event: PointerPosition, track: HTMLElement, step = this.step) {
		return Math.max(this.start, Math.min(this.end - step, this.snapped(event, track, step)));
	}

	/**
	 * Measures the space the grid can fill: the window's height below the frame (vertical) and the frame's width, also
	 * when the sidebar opens. For `{@attach}` on the frame; returns the cleanup.
	 */
	observe(frame: HTMLElement) {
		this.#frame = frame;
		const measure = () => {
			// Position in the document, so a scrolled page measures the same as an unscrolled one.
			const top = frame.getBoundingClientRect().top + scrollY;
			this.available = Math.max(0, innerHeight - top - Number(frame.dataset.reserve ?? 0));
			this.header = frame.querySelector<HTMLElement>('[data-grid-head]')?.offsetHeight ?? 44;
			this.width = frame.clientWidth;
			this.#rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(document.documentElement);
		observer.observe(frame);
		addEventListener('resize', measure);
		return () => {
			observer.disconnect();
			removeEventListener('resize', measure);
			this.#frame = null;
		};
	}

	/**
	 * Ctrl + wheel (or a trackpad pinch, which the browser sends as one) and two fingers spreading stretch the time axis
	 * instead of zooming the page; the time under the pointer stays put. A plain wheel still scrolls natively, and the
	 * frame leaves only panning to the browser (`touch-action`). For `{@attach}` on the frame.
	 */
	gestures(frame: HTMLElement) {
		let pinch: { distance: number; base: number } | null = null;
		const spread = (touches: TouchList) =>
			Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
		const middle = (touches: TouchList) =>
			this.horizontal ? (touches[0].clientX + touches[1].clientX) / 2 : (touches[0].clientY + touches[1].clientY) / 2;
		const onWheel = (event: WheelEvent) => {
			if (!event.ctrlKey && !event.metaKey) return;
			event.preventDefault();
			void this.#zoomAround(this.horizontal ? event.clientX : event.clientY, () =>
				this.zoom.wheel(this.axis, event.deltaY, event.deltaMode),
			);
		};
		const onStart = (event: TouchEvent) => {
			if (event.touches.length === 2) pinch = { distance: spread(event.touches), base: this.zoom.of(this.axis) };
		};
		const onMove = (event: TouchEvent) => {
			if (!pinch || event.touches.length !== 2 || pinch.distance === 0) return;
			event.preventDefault();
			const { base, distance } = pinch;
			const ratio = spread(event.touches) / distance;
			void this.#zoomAround(middle(event.touches), () => this.zoom.pinch(this.axis, base, ratio));
		};
		const onEnd = (event: TouchEvent) => {
			if (event.touches.length < 2) pinch = null;
		};
		frame.addEventListener('wheel', onWheel, { passive: false });
		frame.addEventListener('touchstart', onStart, { passive: true });
		frame.addEventListener('touchmove', onMove, { passive: false });
		frame.addEventListener('touchend', onEnd);
		frame.addEventListener('touchcancel', onEnd);
		return () => {
			frame.removeEventListener('wheel', onWheel);
			frame.removeEventListener('touchstart', onStart);
			frame.removeEventListener('touchmove', onMove);
			frame.removeEventListener('touchend', onEnd);
			frame.removeEventListener('touchcancel', onEnd);
		};
	}

	/** The buttons zoom around the middle of the visible part of the grid; a page's own controls call this too. */
	stepZoom(direction: 1 | -1 | 0) {
		const frame = this.#frame;
		if (!frame) return;
		const rect = frame.getBoundingClientRect();
		const middle = this.horizontal
			? (Math.max(rect.left + this.labelWidth, 0) + Math.min(rect.right, innerWidth)) / 2
			: (Math.max(rect.top + this.header, 0) + Math.min(rect.bottom, innerHeight)) / 2;
		void this.#zoomAround(middle, () =>
			direction === 0 ? this.zoom.reset(this.axis) : this.zoom.step(this.axis, direction),
		);
	}

	/** Applies a zoom change and scrolls the frame so the time at `pointer` (a client coordinate) stays in place. */
	async #zoomAround(pointer: number, change: () => void) {
		const frame = this.#frame;
		const track = frame?.querySelector<HTMLElement>('[data-grid-column]');
		if (!frame || !track) return change();
		const start = (rect: DOMRect) => (this.horizontal ? rect.left : rect.top);
		const minutes = (pointer - start(track.getBoundingClientRect())) / this.pixelsPerMinute;
		change();
		await tick();
		const moved = start(track.getBoundingClientRect()) + minutes * this.pixelsPerMinute - pointer;
		if (this.horizontal) frame.scrollLeft += moved;
		else frame.scrollTop += moved;
	}
}
