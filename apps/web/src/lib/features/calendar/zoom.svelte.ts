import type { Preferences } from '../../platform/types.ts';

/** Vertical: time runs down, one column per person or day. Horizontal: time runs right, one row each. */
export type TimeAxis = 'vertical' | 'horizontal';

/** 1 fits the day into the window; zooming in stretches the time axis up to this factor. */
export const maxZoom = 8;
/** The step of the zoom buttons. */
export const zoomStep = 1.25;

const clamp = (zoom: number) => Math.min(maxZoom, Math.max(1, zoom));

/**
 * The zoom after a Ctrl + wheel turn. A mouse wheel notch (100 px, or 3 lines) zooms by about a quarter; a trackpad
 * pinch sends many small steps and zooms smoothly. Scrolling down zooms out, like in maps.
 */
export function zoomAfterWheel(zoom: number, deltaY: number, deltaMode = 0): number {
	const pixels = deltaMode === 1 ? deltaY * 33 : deltaMode === 2 ? deltaY * 800 : deltaY;
	const next = clamp(zoom * Math.exp(-pixels / 450));
	// Close to the fitted day snaps back to it, so the grid ends exactly at the window's edge again.
	return next < 1.03 ? 1 : Math.round(next * 100) / 100;
}

/**
 * How much the calendar's grid shows, as in the design: «Kompakt» keeps each block to one line, «Standard» (the
 * whole day in the window, as before) shows start, name and detail, «Komfort» stretches the time axis for roomier
 * blocks. Ctrl + wheel and pinching still zoom finely in between.
 */
export const densities = ['compact', 'standard', 'comfort'] as const;
export type Density = (typeof densities)[number];
const densityZoom = { compact: 1, standard: 1, comfort: 1.75 } as const satisfies Record<Density, number>;
export const isDensity = (value: unknown): value is Density => densities.includes(value as Density);

/** The chosen density, remembered on this device; choosing one also sets the zoom it stands for. */
export class CalendarDensity {
	value = $state<Density>('standard');
	readonly #preferences: Preferences;
	readonly #key = 'calendar.density';

	constructor(preferences: Preferences) {
		this.#preferences = preferences;
		const stored = preferences.read<unknown>(this.#key, 'standard');
		if (isDensity(stored)) this.value = stored;
	}

	set(density: Density, zoom: TimeZoom) {
		this.value = density;
		this.#preferences.write(this.#key, density);
		for (const axis of ['vertical', 'horizontal'] as const) zoom.set(axis, densityZoom[density]);
	}
}

/** How far the time axis of a time grid is stretched, per axis and remembered on this device. */
export class TimeZoom {
	#values = $state<Record<TimeAxis, number>>({ vertical: 1, horizontal: 1 });
	readonly #preferences: Preferences;
	readonly #key = 'calendar.zoom';

	constructor(preferences: Preferences) {
		this.#preferences = preferences;
		const stored = preferences.read<Partial<Record<TimeAxis, number>>>(this.#key, {});
		for (const axis of ['vertical', 'horizontal'] as const) {
			const value = stored[axis];
			if (typeof value === 'number' && Number.isFinite(value)) this.#values[axis] = clamp(value);
		}
	}

	of(axis: TimeAxis): number {
		return this.#values[axis];
	}

	wheel(axis: TimeAxis, deltaY: number, deltaMode = 0) {
		this.#set(axis, zoomAfterWheel(this.#values[axis], deltaY, deltaMode));
	}

	step(axis: TimeAxis, direction: 1 | -1) {
		const next = clamp(this.#values[axis] * zoomStep ** direction);
		this.#set(axis, next < 1.03 ? 1 : Math.round(next * 100) / 100);
	}

	/** A two-finger pinch: the zoom at its start, stretched by how far the fingers moved apart. */
	pinch(axis: TimeAxis, base: number, ratio: number) {
		const next = clamp(base * ratio);
		this.#set(axis, next < 1.03 ? 1 : Math.round(next * 100) / 100);
	}

	/** Back to the whole day in the window. */
	reset(axis: TimeAxis) {
		this.#set(axis, 1);
	}

	/** A fixed level, such as a density's. */
	set(axis: TimeAxis, zoom: number) {
		this.#set(axis, clamp(zoom));
	}

	#set(axis: TimeAxis, zoom: number) {
		if (zoom === this.#values[axis]) return;
		this.#values[axis] = zoom;
		this.#preferences.write(this.#key, { ...this.#values });
	}
}
