import type { Appointment, AppointmentKind } from '@clinks/domain/appointments';
import { addDays, minutesBetween, startOfWeek } from '@clinks/domain/dates';
import type { AppointmentId, UserId } from '@clinks/domain/ids';
import { partyVisitLabel } from '@clinks/domain/party';
import type { CalendarDate } from '@clinks/domain/records';
import type { PartyReader } from '../../data/parties/directory.ts';
import { partyTableNames } from '../../data/parties/directory.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import type { BoardChange } from './appointment-board.ts';
import { AppointmentEdits, type AppointmentTimes } from './appointment-edits.ts';
import { appointmentWriter } from './appointment-writes.ts';
import { CalendarPeriod } from './calendar-period.svelte.ts';
import { appointmentDays, calendarRows, type CalendarData } from './calendar-queries.ts';
import {
	unitFor,
	unitsOf,
	type CalendarDisplay,
	type CalendarState,
	type CalendarType,
	type CalendarUnit,
} from './calendar-views.ts';

type CalendarContext = PartyReader &
	Pick<Workspace, 'changes' | 'run' | 't'> & {
		readonly api: { appointments: Pick<Workspace['api']['appointments'], 'list' | 'get' | 'update'> };
		readonly platform: Pick<Workspace['platform'], 'preferences'>;
		readonly session: Pick<Workspace['session'], 'tenantId' | 'user'>;
	};

/**
 * Calendar state: which view and range are shown (the view here, the range through the shared period), whose
 * appointments, and moving them around. Every change of date, view, unit or filter is reported, for the address.
 */
export class CalendarModel {
	readonly resource: Resource<CalendarData>;
	readonly period: CalendarPeriod;
	display = $state<CalendarDisplay>('calendar');
	hiddenPeople = $state<UserId[]>([]);
	hiddenKinds = $state<AppointmentKind[]>([]);
	/** Appointments, tasks or both. */
	types = $state<CalendarType[]>([]);
	/** Only the appointments of the person signed in. */
	onlyMine = $state(false);
	showOpen = $state(true);
	/** The board's «Abgesagt» column. */
	showCancelled = $state(false);
	/** The days loaded: the whole week in day and team view, so another day of it needs nothing new. */
	#loaded: readonly [CalendarDate, CalendarDate] | null = null;
	readonly #onchange: ((state: CalendarState) => void) | undefined;
	/** Only one's own visits: no month grid. */
	readonly #ownOnly: boolean;
	readonly #edits: AppointmentEdits;
	#workspace: CalendarContext;

	constructor(
		workspace: CalendarContext,
		start: {
			state: CalendarState;
			anchor?: CalendarDate;
			ownOnly?: boolean;
			onchange?: (state: CalendarState) => void;
		},
	) {
		this.#workspace = workspace;
		this.#edits = new AppointmentEdits({
			save: appointmentWriter(workspace, (row) => this.label(row)),
			patch: (update) => this.resource.patch((data) => ({ ...data, appointments: data.appointments.map(update) })),
			reload: () => void this.resource.reload(true),
		});
		this.#onchange = start.onchange;
		this.#ownOnly = start.ownOnly ?? false;
		this.display = start.state.display;
		this.onlyMine = start.state.mine;
		this.hiddenKinds = [...start.state.hiddenKinds];
		this.types = [...start.state.types];
		this.period = new CalendarPeriod({
			units: ['day', 'week', 'month'],
			unit: start.state.unit,
			anchor: start.anchor,
			weekdays: { key: 'calendar', preferences: workspace.platform.preferences },
			onselect: (unit) => {
				// A unit the view lacks (a month picked in the team view) shows the grid, or the list of one's own visits.
				if (!this.units.includes(unit)) this.display = this.#ownOnly ? 'list' : 'calendar';
				this.#report();
			},
			onchange: () => {
				const [from, to] = this.loadedRange;
				if (!this.#loaded || from < this.#loaded[0] || to > this.#loaded[1]) void this.resource.reload(true);
			},
		});
		this.resource = new Resource(workspace.changes, [...partyTableNames, 'appointments'], () => {
			this.#loaded = this.loadedRange;
			return calendarRows(workspace, this.#loaded, this.#edits.display);
		});
	}

	get state(): CalendarState {
		return {
			display: this.display,
			unit: this.period.unit,
			mine: this.onlyMine,
			hiddenKinds: this.hiddenKinds,
			types: this.types,
		};
	}

	#report() {
		this.#onchange?.(this.state);
	}

	/** Another view; the unit follows when the view does not offer the current one. A new unit reports itself. */
	setDisplay(display: CalendarDisplay) {
		this.display = display;
		const unit = unitFor(display, this.period.unit, this.#ownOnly);
		if (unit === this.period.unit) this.#report();
		else this.period.setUnit(unit);
	}

	setUnit(unit: CalendarUnit) {
		this.period.setUnit(unitFor(this.display, unit, this.#ownOnly));
	}

	/** The units the current view offers. */
	get units(): readonly CalendarUnit[] {
		return unitsOf(this.display, this.#ownOnly);
	}

	get anchor(): CalendarDate {
		return this.period.anchor;
	}

	get loadedRange(): readonly [CalendarDate, CalendarDate] {
		if (this.period.unit !== 'day') return this.period.range;
		const monday = startOfWeek(this.period.anchor);
		return [monday, addDays(monday, 6)];
	}

	/** At a glance for one day: appointments, booked time and visits nobody has yet. */
	daySummary(date: CalendarDate): { count: number; minutes: number; open: number } {
		const rows = this.on(date).filter((row) => row.status !== 'cancelled');
		return {
			count: rows.length,
			minutes: rows.reduce((sum, row) => sum + minutesBetween(row.start, row.end), 0),
			open: rows.filter((row) => row.assigneeId === null).length,
		};
	}

	readonly visible = $derived.by((): Appointment[] => {
		if (!this.#workspace.session.can('calendar.read') || !this.shows('appointments')) return [];
		const me = this.#workspace.session.user?.id;
		return (this.resource.data?.appointments ?? []).filter(
			(row) =>
				!this.hiddenKinds.includes(row.kind) &&
				(this.onlyMine
					? row.assigneeId === me
					: row.assigneeId === null
						? this.showOpen
						: !this.hiddenPeople.includes(row.assigneeId)),
		);
	});
	readonly #onDay = $derived(appointmentDays(this.visible));

	on(date: CalendarDate, assigneeId?: UserId | null) {
		return this.#onDay(date, assigneeId);
	}

	togglePerson(id: UserId) {
		this.hiddenPeople = this.hiddenPeople.includes(id)
			? this.hiddenPeople.filter((candidate) => candidate !== id)
			: [...this.hiddenPeople, id];
	}

	toggleKind(kind: AppointmentKind) {
		this.hiddenKinds = this.hiddenKinds.includes(kind)
			? this.hiddenKinds.filter((candidate) => candidate !== kind)
			: [...this.hiddenKinds, kind];
		this.#report();
	}

	/** Only one field's appointments (the field switch in a workspace with both), or both again with `null`. */
	showField(field: 'physio' | 'spitex' | null) {
		const others = this.hiddenKinds.filter((kind) => kind !== 'physio' && kind !== 'spitex');
		this.hiddenKinds = field === null ? others : [...others, field === 'physio' ? 'spitex' : 'physio'];
		this.#report();
	}

	/** The field shown alone, when the other one is hidden. */
	get soloField(): 'physio' | 'spitex' | null {
		const physio = this.hiddenKinds.includes('physio');
		const spitex = this.hiddenKinds.includes('spitex');
		return physio === spitex ? null : physio ? 'spitex' : 'physio';
	}

	toggleMine() {
		this.onlyMine = !this.onlyMine;
		this.#report();
	}

	shows(type: CalendarType): boolean {
		return this.types.includes(type);
	}

	/** Shows or hides a type; one always stays. */
	toggleType(type: CalendarType) {
		const types = this.shows(type) ? this.types.filter((candidate) => candidate !== type) : [...this.types, type];
		if (types.length === 0) return;
		this.types = types;
		this.#report();
	}

	/** Only this type: the board's single choice. */
	showOnly(type: CalendarType) {
		this.types = [type];
		this.#report();
	}

	contactName(appointment: Appointment) {
		if (!appointment.partyId || !this.#workspace.session.can('contacts.read')) return null;
		return this.resource.data?.contacts.get(appointment.partyId)?.name ?? null;
	}
	label(appointment: Appointment): string {
		return partyVisitLabel(appointment, this.contactName(appointment));
	}

	find(id: AppointmentId | string | null): Appointment | null {
		return this.resource.data?.appointments.find((row) => row.id === id) ?? null;
	}

	/** Moves an appointment to a new start (and optionally person), keeping its duration. */
	move(appointment: Appointment, start: Date, assigneeId: UserId | null = appointment.assigneeId) {
		const duration = new Date(appointment.end).getTime() - new Date(appointment.start).getTime();
		const patch = { start: start.toISOString(), end: new Date(start.getTime() + duration).toISOString(), assigneeId };
		return this.#edits.submit(appointment, { kind: 'move', patch });
	}

	change(appointment: Appointment, change: BoardChange, column: string) {
		return this.#edits.submit(appointment, { kind: 'board', patch: change, column });
	}

	retime(appointment: Appointment, times: AppointmentTimes) {
		return this.#edits.resize(appointment, times);
	}
}
