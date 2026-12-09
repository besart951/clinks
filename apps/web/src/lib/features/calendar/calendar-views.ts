import { appointmentKinds, type AppointmentKind, type ModuleKey, type Permission } from '@clinks/domain/types';

/**
 * The calendar's views of the same appointments, switched like tabs: the grid, one row or column per person, an
 * agenda and a board by status. The period (day, week, month) is a second axis in the toolbar; which units a view
 * offers is fixed here. Who may see which view follows the role; the URL keeps the choice, and the last one a person
 * used is remembered on the device.
 */
export const calendarDisplays = ['calendar', 'team'] as const;
export type CalendarDisplay = (typeof calendarDisplays)[number];

export const calendarUnits = ['day', 'week', 'month'] as const;
export type CalendarUnit = (typeof calendarUnits)[number];

export const displayUnits = {
	calendar: ['day', 'week', 'month'],
	team: ['day'],
} as const satisfies Record<CalendarDisplay, readonly CalendarUnit[]>;

export interface CalendarState {
	display: CalendarDisplay;
	unit: CalendarUnit;
	/** Only the person's own appointments. */
	mine: boolean;
	/** Kinds left out; empty shows every kind. */
	hiddenKinds: AppointmentKind[];
}

export interface CalendarSession {
	can(permission: Permission): boolean;
	hasModule(module: ModuleKey): boolean;
}

/** The views and appointment kinds a person gets: kinds only of the modules the workspace has. */
export function calendarAccess(session: CalendarSession): {
	displays: CalendarDisplay[];
	kinds: AppointmentKind[];
} {
	const kinds = appointmentKinds.filter((kind) =>
		kind === 'physio' || kind === 'spitex' ? session.hasModule(kind) : true,
	);
	return { displays: session.can('calendar.read') ? ['calendar', 'team'] : [], kinds };
}

/** Where the last view a person used is kept on the device. */
export const rememberedViewKey = 'clinks.calendar.view';

const isDisplay = (value: string | null): value is CalendarDisplay =>
	calendarDisplays.includes(value as CalendarDisplay);
const isUnit = (value: string | null): value is CalendarUnit => calendarUnits.includes(value as CalendarUnit);
const isKind = (value: string): value is AppointmentKind => appointmentKinds.includes(value as AppointmentKind);

/** A unit the display offers: the one asked for, else the display's first. */
export function unitFor(display: CalendarDisplay, unit: CalendarUnit | null): CalendarUnit {
	const units: readonly CalendarUnit[] = displayUnits[display];
	return unit && units.includes(unit) ? unit : units[0];
}

/**
 * The state from the address, then from what the person last used, then the default: the day on a phone, the
 * week on a wide screen. Older addresses still work: `view=day|week|month` is the grid in that unit and
 * `view=resources` the team.
 */
export function readCalendarState(
	query: URLSearchParams,
	options: {
		displays: readonly CalendarDisplay[];
		remembered?: { display?: string; unit?: string } | null;
		phone: boolean;
	},
): CalendarState {
	const view = query.get('view');
	const legacy: { display: CalendarDisplay; unit: CalendarUnit } | null = isUnit(view)
		? { display: 'calendar', unit: view }
		: view === 'resources'
			? { display: 'team', unit: 'day' }
			: null;
	const remembered = { display: options.remembered?.display ?? null, unit: options.remembered?.unit ?? null };
	const allowed = (display: string | null): display is CalendarDisplay =>
		isDisplay(display) && options.displays.includes(display);
	const display =
		[legacy?.display ?? null, view, remembered.display].find(allowed) ?? options.displays[0] ?? 'calendar';
	const asked = legacy?.unit ?? query.get('unit');
	// What the person used last counts only for an address that asks for nothing.
	const fallback = view || query.get('unit') ? null : remembered.unit;
	const unit = unitFor(display, isUnit(asked) ? asked : isUnit(fallback) ? fallback : options.phone ? 'day' : 'week');
	return {
		display,
		unit,
		mine: query.get('mine') === '1',
		hiddenKinds: (query.get('hide') ?? '').split(',').filter(isKind),
	};
}

/** The address parameters for a state; defaults are left out. */
export function calendarQuery(state: CalendarState): Record<string, string | null> {
	return {
		view: state.display,
		unit: state.unit,
		mine: state.mine ? '1' : null,
		hide: state.hiddenKinds.length > 0 ? state.hiddenKinds.join(',') : null,
	};
}

/** The units the display offers, for the period switch. */
export function unitsOf(display: CalendarDisplay): readonly CalendarUnit[] {
	return displayUnits[display];
}
