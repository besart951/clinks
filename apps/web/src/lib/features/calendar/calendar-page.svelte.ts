import { atTime, isoWeekday, minutesToTime, today } from '@clinks/domain/dates';
import type { PartyId } from '@clinks/domain/ids';
import type { Appointment } from '@clinks/domain/appointments';
import type { CalendarDate } from '@clinks/domain/records';
import type { Task } from '@clinks/domain/tasks';
import { personBadge } from '@clinks/ui/kit/avatar';
import { CalendarBookingHours } from '#lib/features/booking/calendar-availability.svelte';
import { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
import { PlannerModel } from '#lib/features/planner/planner.svelte';
import { href, routeQuery, setQuery, type RouteUrl } from '#lib/navigation';
import type { Resource } from '#lib/state/resource.svelte';
import type { Workspace } from '#lib/workspace.svelte';
import { headingOf } from './appointment-heading';
import { AxisSetting } from './axis.svelte';
import { CalendarModel } from './calendar.svelte';
import {
	boardType,
	calendarAccess,
	calendarQuery,
	readCalendarState,
	rememberedViewKey,
	type CalendarAccess,
} from './calendar-views';
import type { GridColumn, GridHandlers } from './grid-types';
import { GridSelection } from './time-grid.svelte';
import { CalendarDensity, TimeZoom } from './zoom.svelte';

/** A new appointment's start in the sheet: day, times, who does it and for whom. */
export interface AppointmentDraft {
	date: string;
	startTime: string;
	endTime: string;
	assigneeId: Appointment['assigneeId'];
	partyId: PartyId | null;
}

/** What the page's panels do; the page hands them in, because the panels are its components. */
export interface CalendarPanels {
	/** Opens an appointment in the sheet, or a new one from a draft. */
	show(appointment: Appointment | null, draft?: AppointmentDraft): void;
	newVisit(): void;
	newTask(): void;
	openTask(task: Task): void;
}

/**
 * The calendar page: who may see which view, the calendar and its tasks, the grid's settings and what the page shows
 * now. The page keeps only its layout and its panels (the appointment sheet, the task window, the tour plan).
 */
export class CalendarPage {
	readonly access: CalendarAccess;
	readonly model: CalendarModel;
	readonly axis: AxisSetting;
	/** One zoom for the grid; set through the density (beside the period, or in «⋯» on a phone) or Ctrl + wheel. */
	readonly zoom: TimeZoom;
	readonly density: CalendarDensity;
	readonly people: PeopleDirectory;
	readonly hours: CalendarBookingHours;
	/** The appointment open in the panel, highlighted in the grid and the month. */
	readonly selection = new GridSelection();
	/** Tasks with the planner: due ones in the grid and the list, all of them on the board. */
	readonly tasks: PlannerModel | null;
	/** In a Spitex workspace the team view is the tour plan, with its own day, tools and dialogs. */
	readonly spitexPlan: boolean;
	readonly #workspace: Workspace;
	readonly #panels: CalendarPanels;
	readonly #query: URLSearchParams;

	constructor(workspace: Workspace, route: { readonly url: RouteUrl }, panels: CalendarPanels) {
		this.#workspace = workspace;
		this.#panels = panels;
		this.#query = routeQuery(route.url);
		const { session } = workspace;
		const preferences = workspace.platform.preferences;
		const access = calendarAccess(session);
		this.access = access;
		this.model = new CalendarModel(workspace, {
			anchor: this.#query.get('date') ?? undefined,
			ownOnly: access.ownOnly,
			state: readCalendarState(this.#query, {
				displays: access.displays,
				types: access.types,
				remembered: preferences.read<{ display?: string; unit?: string } | null>(rememberedViewKey, null),
				phone: window.innerWidth < 768,
				ownOnly: access.ownOnly,
			}),
			onchange: (state) => {
				preferences.write(rememberedViewKey, { display: state.display, unit: state.unit });
				void setQuery(route.url, { ...calendarQuery(state, access.types), date: this.model.anchor });
			},
		});
		this.axis = new AxisSetting(route);
		this.zoom = new TimeZoom(preferences);
		this.density = new CalendarDensity(preferences);
		this.people = new PeopleDirectory(workspace);
		this.hours = new CalendarBookingHours(workspace);
		this.spitexPlan = session.hasModule('spitex') && session.can('spitex.read');
		this.tasks = access.types.includes('tasks') ? new PlannerModel(workspace, () => this.model.onlyMine) : null;
	}

	get period() {
		return this.model.period;
	}
	get #session() {
		return this.#workspace.session;
	}
	get canWrite() {
		return this.#session.can('calendar.write');
	}
	get team() {
		return this.model.display === 'team';
	}
	get touring() {
		return this.team && this.spitexPlan;
	}
	get listing() {
		return this.model.display === 'list';
	}
	/** One's own Spitex visits as released to them («Meine Einsätze»). */
	get ownList() {
		return this.listing && this.model.onlyMine && this.access.ownVisits;
	}
	/** Care staff without the calendar: their own released visits in the grid. */
	get ownGrid() {
		return this.access.ownOnly && this.model.display === 'calendar';
	}
	/** The month as a grid of days. */
	get month() {
		return this.model.display === 'calendar' && this.period.unit === 'month';
	}
	/** A time grid: a day or a week of the calendar, or the team's day. */
	get timed() {
		return !this.month && !this.listing && this.model.display !== 'board';
	}
	/** The tasks' board: columns by status, no period. */
	get taskBoard() {
		return (
			!!this.tasks && this.model.display === 'board' && boardType(this.model.state, this.access.boards) === 'tasks'
		);
	}
	/** Tasks due in the period, in the grid, the month and the list. */
	get dueTasks() {
		return !!this.tasks && this.model.shows('tasks') && !this.team;
	}
	get canWriteTasks() {
		return !!this.tasks && this.#session.can('planner.write');
	}
	/** A visit also needs the right to plan Spitex; a task the planner's. */
	get canCreate() {
		return this.taskBoard ? this.canWriteTasks : this.canWrite && (!this.touring || this.#session.can('spitex.write'));
	}
	get newLabel() {
		if (this.touring) return 'ui.ws.spitex.new_visit';
		return this.taskBoard ? 'ui.ws.command.new_task' : 'ui.ws.command.new_appointment';
	}
	get bookingInbox() {
		return this.#session.hasModule('physio') && (this.canWrite || this.#session.can('booking.manage'));
	}
	/** Anything for the «⋯» beside the primary action. */
	get hasMore() {
		return (
			this.bookingInbox || (this.canWriteTasks && !this.taskBoard) || (this.canWrite && this.taskBoard) || this.ownList
		);
	}
	/** What the grid waits for: the calendar, or the tasks alone for someone without it. */
	get loading(): Resource<unknown> {
		return this.#session.can('calendar.read') || !this.tasks ? this.model.resource : this.tasks.resource;
	}

	/** Behind the «i»: what the page is for, then how the view on show is worked (for those who may change it). */
	get about() {
		const workspace = this.#workspace;
		const page = workspace.t(this.access.ownOnly ? 'ui.ws.visits.text' : 'ui.ws.calendar.page_text');
		const help = this.#help;
		return help ? `${page}\n\n${workspace.t(help)}` : page;
	}
	get #help() {
		if (this.taskBoard) return this.canWriteTasks ? 'ui.ws.planner.keyboard_hint' : null;
		if (!this.canWrite) return null;
		if (this.model.display === 'board') return 'ui.ws.calendar.board_hint';
		return this.axis.value === 'horizontal' ? 'ui.ws.calendar.hint_horizontal' : 'ui.ws.calendar.hint';
	}

	/** The period's appointments day by day, for the list. */
	readonly agenda = $derived(
		this.period.shownDays.map((date) => ({
			date,
			appointments: this.model.on(date).toSorted((left, right) => left.start.localeCompare(right.start)),
			tasks: this.dueTasks && this.tasks ? this.tasks.due(date) : [],
		})),
	);

	/** The grid's columns: one per person on the team's day, else one per day of the period. */
	readonly columns = $derived.by((): GridColumn[] => (this.team ? this.#staffColumns() : this.#dayColumns()));

	#staffColumns(): GridColumn[] {
		const { model, people, hours } = this;
		const date = model.anchor;
		const staff = people.people.filter((person) => !model.hiddenPeople.includes(person.id));
		const open: GridColumn = {
			key: 'open',
			label: this.#workspace.t('ui.ws.calendar.open'),
			date,
			assigneeId: null,
			appointments: model.on(date, null),
		};
		return [
			...staff.map((person) => ({
				key: person.id,
				label: person.name,
				href: href(`/team/${person.id}?from=${encodeURIComponent('/calendar?view=team')}`),
				sublabel: person.jobTitle,
				date,
				assigneeId: person.id,
				bands: hours.bands(date, person.id),
				appointments: model.on(date, person.id),
			})),
			...(model.showOpen ? [open] : []),
		];
	}

	#dayColumns(): GridColumn[] {
		const { period, model, hours } = this;
		const workspace = this.#workspace;
		const { i18n } = workspace;
		const week = period.unit === 'week';
		return period.shownDays.map((day) => ({
			key: day,
			label: i18n.format(day, { weekday: 'short', day: 'numeric' }),
			hide:
				week && period.shownDays.length > 1
					? {
							label: workspace.t('ui.ws.calendar.hide_day', { day: i18n.format(day, { weekday: 'short' }) }),
							run: () => period.hideWeekday(isoWeekday(day)),
						}
					: undefined,
			sublabel: period.unit === 'day' ? i18n.format(day, { month: 'long', year: 'numeric' }) : undefined,
			day: week
				? { weekday: i18n.format(day, { weekday: 'short' }).replace('.', ''), number: Number(day.slice(8)) }
				: undefined,
			date: day,
			appointments: model.on(day),
			bands: hours.bands(day),
			highlight: day === today(),
		}));
	}

	#nameOf(visit: Appointment) {
		return visit.partyId ? this.model.resource.data?.contacts.get(visit.partyId)?.name : null;
	}

	/** How every view names, colours, opens and moves an appointment. */
	readonly handlers: GridHandlers = {
		label: (visit) => headingOf(this.#workspace, visit, this.#nameOf(visit)).name,
		detail: (visit) => headingOf(this.#workspace, visit, this.#nameOf(visit)).detail,
		open: (appointment) => this.#panels.show(appointment),
		create: (date, minutes, assigneeId) => this.create(date, minutes, assigneeId),
		drop: (appointment, date, minutes, assigneeId) =>
			this.model.move(
				appointment,
				new Date(atTime(date, minutesToTime(minutes))),
				assigneeId === undefined ? appointment.assigneeId : assigneeId,
			),
		resize: (appointment, times) => this.model.retime(appointment, times),
		// The person's colour, as in the design; open appointments are orange and say «Offen».
		color: (appointment) =>
			appointment.assigneeId === null
				? 'var(--label-orange)'
				: (this.people.get(appointment.assigneeId)?.avatarColor ?? 'var(--label-gray)'),
		assignee: (appointment) => this.people.get(appointment.assigneeId)?.name ?? null,
		short: (appointment) => {
			if (appointment.assigneeId === null) return this.#workspace.t('ui.ws.calendar.open_short');
			const name = this.people.get(appointment.assigneeId)?.name;
			return name ? personBadge(name).initials : null;
		},
	};

	/** Loads the calendar (or only one's own released visits), the tasks and the booking hours; returns the cleanup. */
	connect() {
		const stopCalendar = this.#session.can('calendar.read') ? this.model.resource.connect() : () => {};
		const stopTasks = this.tasks ? this.tasks.resource.connect() : () => {};
		void this.#workspace.run(() => this.hours.load());
		void this.#openFromQuery();
		return () => {
			stopCalendar();
			stopTasks();
		};
	}

	/** `?new=1` starts something new, `?appointment=…` opens one (from a notification or a link). */
	async #openFromQuery() {
		const query = this.#query;
		const appointmentId = query.get('appointment');
		if (query.get('new') === '1' && this.taskBoard) this.newItem();
		else if (query.get('new') === '1' && this.canWrite) {
			const contact = query.get('contact') as PartyId | null;
			this.create(this.model.anchor, 9 * 60, this.#session.user?.id, contact);
		} else if (appointmentId) {
			const appointment =
				this.model.find(appointmentId) ??
				(await this.#workspace.api.appointments.get(appointmentId as Appointment['id']).catch(() => null));
			if (appointment) this.#panels.show(appointment);
		}
	}

	/** A new appointment of half an hour, for the signed-in person unless another (or nobody) is given. */
	create(date: string, minutes: number, assigneeId?: Appointment['assigneeId'], partyId: PartyId | null = null) {
		this.#panels.show(null, {
			date,
			startTime: minutesToTime(minutes),
			endTime: minutesToTime(Math.min(minutes + 30, 23 * 60)),
			assigneeId: assigneeId === undefined ? (this.#session.user?.id ?? null) : assigneeId,
			partyId,
		});
	}

	/** «Neu» and the N key: a visit in the tour plan, a task on the tasks' board, an appointment everywhere else. */
	newItem() {
		if (!this.canCreate) return;
		if (this.touring) this.#panels.newVisit();
		else if (this.taskBoard) this.#panels.newTask();
		else this.create(this.model.anchor, 9 * 60);
	}

	newTask() {
		this.#panels.newTask();
	}

	openTask(task: Task) {
		this.#panels.openTask(task);
	}

	/** A day of the month opens as a day. */
	openDay(date: CalendarDate) {
		this.period.pick('day', date);
	}

	/** One's own visit opens its day in the list, with the address, the route and what to record. */
	openInList(date: CalendarDate) {
		this.period.setAnchor(date);
		this.model.setDisplay('list');
		this.model.setUnit('day');
	}
}
