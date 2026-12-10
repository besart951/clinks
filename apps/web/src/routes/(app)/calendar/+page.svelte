<script lang="ts">
	import { CalendarBookingHours } from '#lib/features/booking/calendar-availability.svelte';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import Plus from '@lucide/svelte/icons/plus';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import { Button } from '@clinks/ui/components/ui/button';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import TimeGrid, { type GridColumn, type GridHandlers } from '#lib/components/calendar/TimeGrid.svelte';
	import CalendarToolbar from '#lib/components/calendar/CalendarToolbar.svelte';
	import CalendarViewTabs from '#lib/components/calendar/CalendarViewTabs.svelte';
	import CalendarFilters from '#lib/components/calendar/CalendarFilters.svelte';
	import UnitSwitch from '#lib/components/calendar/UnitSwitch.svelte';
	import TourPlan from '#lib/components/spitex/TourPlan.svelte';
	import OwnVisits from '#lib/components/spitex/OwnVisits.svelte';
	import OwnVisitGrid from '#lib/components/spitex/OwnVisitGrid.svelte';
	import TaskChips from '#lib/components/calendar/TaskChips.svelte';
	import AppointmentBoard from '#lib/components/calendar/AppointmentBoard.svelte';
	import TaskBoard from '#lib/components/planner/TaskBoard.svelte';
	import TaskLayer from '#lib/components/planner/TaskLayer.svelte';
	import { PlannerModel } from '#lib/features/planner/planner.svelte';
	import ListTodo from '@lucide/svelte/icons/list-todo';
	import CalendarPlus from '@lucide/svelte/icons/calendar-plus';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import { innerWidth } from 'svelte/reactivity/window';
	import AgendaList from '#lib/components/calendar/AgendaList.svelte';
	import Printer from '@lucide/svelte/icons/printer';
	import Forbidden from '#lib/components/common/Forbidden.svelte';
	import Segments from '#lib/components/common/Segments.svelte';
	import AxisToggle from '#lib/components/calendar/AxisToggle.svelte';
	import FieldSwitch from '#lib/components/calendar/FieldSwitch.svelte';
	import { CalendarDensity, TimeZoom, densities } from '#lib/features/calendar/zoom.svelte';
	import { personBadge } from '@clinks/ui/kit/avatar';
	import { MediaQuery } from 'svelte/reactivity';
	import FloatingAddButton from '#lib/components/common/FloatingAddButton.svelte';
	import { AxisSetting } from '#lib/features/calendar/axis.svelte';
	import MonthGrid from '#lib/components/calendar/MonthGrid.svelte';
	import AppointmentSheet from '#lib/components/calendar/AppointmentSheet.svelte';
	import { CalendarModel } from '#lib/features/calendar/calendar.svelte';
	import {
		boardType,
		calendarAccess,
		calendarQuery,
		readCalendarState,
		rememberedViewKey,
	} from '#lib/features/calendar/calendar-views';
	import { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import { headingOf } from '#lib/features/calendar/appointment-heading';
	import { atTime, isoWeek, isoWeekday, minutesToTime, startOfWeek, today, weekDays } from '@clinks/domain/dates';
	import type { Appointment, CalendarDate, Task } from '@clinks/domain/types';
	import type { PartyId } from '@clinks/domain/ids';
	import { href, navigate, routeQuery, setQuery } from '#lib/navigation';
	import Inbox from '@lucide/svelte/icons/inbox';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { Resource } from '#lib/state/resource.svelte';

	const workspace = useWorkspace();
	const session = workspace.session;
	const query = routeQuery(page.url);
	const preferences = workspace.platform.preferences;
	const access = calendarAccess(session);
	const model = new CalendarModel(workspace, {
		anchor: query.get('date') ?? undefined,
		ownOnly: access.ownOnly,
		state: readCalendarState(query, {
			displays: access.displays,
			types: access.types,
			remembered: preferences.read<{ display?: string; unit?: string } | null>(rememberedViewKey, null),
			phone: window.innerWidth < 768,
			ownOnly: access.ownOnly,
		}),
		onchange: (state) => {
			preferences.write(rememberedViewKey, { display: state.display, unit: state.unit });
			void setQuery(page.url, calendarQuery(state, access.types));
		},
	});
	const period = model.period;
	const axis = new AxisSetting(page.url);
	/** One zoom for the grid; set through the density (beside the period, or in «⋯» on a phone) or Ctrl + wheel. */
	const zoom = new TimeZoom(workspace.platform.preferences);
	const density = new CalendarDensity(workspace.platform.preferences);
	const densityOptions = $derived(
		densities.map((value) => ({ value, label: workspace.t(`ui.ws.calendar.density_${value}`) })),
	);
	/** The grid on show, the calendar's or one's own visits', for the zoom buttons. */
	let grid = $state<TimeGrid | OwnVisitGrid>();
	const wide = new MediaQuery('min-width: 48rem');
	const people = new PeopleDirectory(workspace);
	const hours = new CalendarBookingHours(workspace);
	const canWrite = $derived(session.can('calendar.write'));
	let sheet = $state<AppointmentSheet>();
	/** In a Spitex workspace the team view is the tour plan, with its own day, tools and dialogs. */
	const spitexPlan = session.hasModule('spitex') && session.can('spitex.read');
	let plan = $state<TourPlan>();
	/** The appointment open in the panel, highlighted in the grid. */
	let selectedId = $state<string | null>(null);
	/** Tasks with the planner: due ones in the grid and the list, all of them on the board. */
	const tasks = access.types.includes('tasks') ? new PlannerModel(workspace, () => model.onlyMine) : null;
	let taskLayer = $state<TaskLayer>();
	/** Room a docked task window takes on the right, so the calendar is not under it. */
	let reserved = $state(0);
	let frame = $state<HTMLElement | null>(null);
	/** Only what the window really covers: the page may already end left of it. */
	const aside = $derived(
		reserved && frame && innerWidth.current
			? Math.max(0, frame.getBoundingClientRect().right - (innerWidth.current - reserved) + 16)
			: 0,
	);

	onMount(() => {
		// Without the calendar only one's own released visits load, in their own view.
		const stopCalendar = session.can('calendar.read') ? model.resource.connect() : () => {};
		const stopTasks = tasks ? tasks.resource.connect() : () => {};
		const stop = () => {
			stopCalendar();
			stopTasks();
		};
		void workspace.run(() => hours.load());
		const stopShortcut = workspace.registerNewAction(newItem);
		void openFromQuery();
		return () => {
			stop();
			stopShortcut();
		};
	});

	async function openFromQuery() {
		const appointmentId = query.get('appointment');
		if (query.get('new') === '1' && taskBoard) newItem();
		else if (query.get('new') === '1' && canWrite) {
			create(model.anchor, 9 * 60, session.user?.id, (query.get('contact') as PartyId | null) ?? null);
		} else if (appointmentId) {
			const appointment =
				model.find(appointmentId) ??
				(await workspace.api.appointments.get(appointmentId as Appointment['id']).catch(() => null));
			if (appointment) sheet?.show(appointment);
		}
	}

	function create(
		date: string,
		minutes: number,
		assigneeId: Appointment['assigneeId'] | undefined,
		partyId: PartyId | null = null,
	) {
		sheet?.show(null, {
			date,
			startTime: minutesToTime(minutes),
			endTime: minutesToTime(Math.min(minutes + 30, 23 * 60)),
			assigneeId: assigneeId === undefined ? (session.user?.id ?? null) : assigneeId,
			partyId,
		});
	}

	const nameOf = (visit: Appointment) =>
		visit.partyId ? model.resource.data?.contacts.get(visit.partyId)?.name : null;

	const handlers: GridHandlers = {
		label: (visit) => headingOf(workspace, visit, nameOf(visit)).name,
		detail: (visit) => headingOf(workspace, visit, nameOf(visit)).detail,
		open: (appointment) => sheet?.show(appointment),
		create: (date, minutes, assigneeId) => create(date, minutes, assigneeId),
		drop: (appointment, date, minutes, assigneeId) =>
			model.move(
				appointment,
				new Date(atTime(date, minutesToTime(minutes))),
				assigneeId === undefined ? appointment.assigneeId : assigneeId,
			),
		resize: (appointment, times) => model.retime(appointment, times),
		// The person's colour, as in the design; open appointments are orange and say «Offen».
		color: (appointment) =>
			appointment.assigneeId === null
				? 'var(--label-orange)'
				: (people.get(appointment.assigneeId)?.avatarColor ?? 'var(--label-gray)'),
		assignee: (appointment) => people.get(appointment.assigneeId)?.name ?? null,
		short: (appointment) => {
			if (appointment.assigneeId === null) return workspace.t('ui.ws.calendar.open_short');
			const name = people.get(appointment.assigneeId)?.name;
			return name ? personBadge(name).initials : null;
		},
	};

	const columns = $derived.by((): GridColumn[] => {
		if (team) {
			const staff = people.people.filter((person) => !model.hiddenPeople.includes(person.id));
			return [
				...staff.map((person) => ({
					key: person.id,
					label: person.name,
					href: href(`/team/${person.id}?from=${encodeURIComponent('/calendar?view=team')}`),
					sublabel: person.jobTitle,
					date: model.anchor,
					assigneeId: person.id,
					bands: hours.bands(model.anchor, person.id),
					appointments: model.on(model.anchor, person.id),
				})),
				...(model.showOpen
					? [
							{
								key: 'open',
								label: workspace.t('ui.ws.calendar.open'),
								date: model.anchor,
								assigneeId: null,
								appointments: model.on(model.anchor, null),
							},
						]
					: []),
			];
		}
		return period.shownDays.map((day) => ({
			key: day,
			label: workspace.i18n.format(day, { weekday: 'short', day: 'numeric' }),
			hide:
				period.unit === 'week' && period.shownDays.length > 1
					? {
							label: workspace.t('ui.ws.calendar.hide_day', {
								day: workspace.i18n.format(day, { weekday: 'short' }),
							}),
							run: () => period.hideWeekday(isoWeekday(day)),
						}
					: undefined,
			sublabel: period.unit === 'day' ? workspace.i18n.format(day, { month: 'long', year: 'numeric' }) : undefined,
			day:
				period.unit === 'week'
					? { weekday: workspace.i18n.format(day, { weekday: 'short' }).replace('.', ''), number: Number(day.slice(8)) }
					: undefined,
			date: day,
			appointments: model.on(day),
			bands: hours.bands(day),
			highlight: day === today(),
		}));
	});

	const bookingInbox = $derived(session.hasModule('physio') && (canWrite || session.can('booking.manage')));
	const team = $derived(model.display === 'team');
	const touring = $derived(team && spitexPlan);
	const listing = $derived(model.display === 'list');
	/** One's own Spitex visits as released to them («Meine Einsätze»). */
	const ownList = $derived(listing && model.onlyMine && access.ownVisits);
	/** Care staff without the calendar: their own released visits in the grid. */
	const ownGrid = $derived(access.ownOnly && model.display === 'calendar');
	let own = $state<OwnVisits>();
	/** The period's appointments day by day, for the list. */
	const agenda = $derived(
		period.shownDays.map((date) => ({
			date,
			appointments: model.on(date).toSorted((left, right) => left.start.localeCompare(right.start)),
			tasks: dueTasks && tasks ? tasks.due(date) : [],
		})),
	);
	/** The tasks' board: columns by status, no period. */
	const taskBoard = $derived(!!tasks && model.display === 'board' && boardType(model.state, access.boards) === 'tasks');
	/** Tasks due in the period, in the grid, the month and the list. */
	const dueTasks = $derived(!!tasks && model.shows('tasks') && !team);
	const canWriteTasks = $derived(!!tasks && session.can('planner.write'));
	/** A visit also needs the right to plan Spitex; a task the planner's. */
	const canCreate = $derived(taskBoard ? canWriteTasks : canWrite && (!touring || session.can('spitex.write')));
	const newLabel = $derived(
		touring ? 'ui.ws.spitex.new_visit' : taskBoard ? 'ui.ws.command.new_task' : 'ui.ws.command.new_appointment',
	);

	/** «Neu» and the N key: a visit in the tour plan, a task on the tasks' board, an appointment everywhere else. */
	function newItem() {
		if (!canCreate) return;
		if (touring) plan?.createVisit();
		else if (taskBoard) taskLayer?.create();
		else create(model.anchor, 9 * 60, session.user?.id);
	}

	/** How the view on show is worked: only for those who may change something there. */
	const help = $derived.by(() => {
		if (taskBoard) return canWriteTasks ? 'ui.ws.planner.keyboard_hint' : null;
		if (!canWrite) return null;
		if (model.display === 'board') return 'ui.ws.calendar.board_hint';
		return axis.value === 'horizontal' ? 'ui.ws.calendar.hint_horizontal' : 'ui.ws.calendar.hint';
	});
	/** Behind the «i»: what the page is for, then how the view on show is worked. */
	const about = $derived(
		[workspace.t(access.ownOnly ? 'ui.ws.visits.text' : 'ui.ws.calendar.page_text'), help && workspace.t(help)]
			.filter(Boolean)
			.join('\n\n'),
	);

	/** Anything for the «⋯» beside the primary action. */
	const hasMore = $derived(bookingInbox || (canWriteTasks && !taskBoard) || (canWrite && taskBoard) || ownList);

	function openTask(task: Task) {
		taskLayer?.open(task);
	}
	/** The month as a grid of days. */
	const month = $derived(model.display === 'calendar' && period.unit === 'month');
	/** A time grid: a day or a week of the calendar, or the team's day. */
	const timed = $derived(!month && !listing && model.display !== 'board');
	/** What the grid waits for: the calendar, or the tasks alone for someone without it. */
	const loading = $derived<Resource<unknown>>(session.can('calendar.read') || !tasks ? model.resource : tasks.resource);

	function openDay(date: string) {
		period.setAnchor(date);
		model.setUnit('day');
	}

	/** One's own visit opens its day in the list, with the address, the route and what to record. */
	function openInList(date: string) {
		period.setAnchor(date);
		model.setDisplay('list');
		model.setUnit('day');
	}
</script>

{#snippet dayTasks(date: CalendarDate, limit: number)}
	{#if tasks}<TaskChips tasks={tasks.due(date)} onopen={openTask} {limit} />{/if}
{/snippet}
{#snippet columnTasks(column: GridColumn)}{@render dayTasks(column.date, 3)}{/snippet}
{#snippet monthTasks(date: CalendarDate)}{@render dayTasks(date, 2)}{/snippet}

{#snippet views()}
	{#if model.display === 'board'}
		<AppointmentBoard {model} {handlers} open={access.kinds.includes('spitex')} />
	{:else if listing}
		<AgendaList days={agenda} {handlers} ontask={openTask} />
	{:else if month}
		<MonthGrid
			bind:selectedId
			days={period.shownDays}
			month={model.anchor.slice(0, 7)}
			handlers={{
				appointmentsOn: (date) => model.on(date),
				color: handlers.color,
				label: handlers.label,
				open: handlers.open,
				day: openDay,
				hideWeekday: (weekday) => period.hideWeekday(weekday),
				allDay: dueTasks ? monthTasks : undefined,
			}}
		/>
	{:else}
		<TimeGrid
			bind:this={grid}
			{columns}
			{handlers}
			view={{
				zoom,
				density: density.value,
				corner: team ? undefined : weekCorner,
				allDay: dueTasks ? columnTasks : undefined,
			}}
			axis={axis.value}
			bind:selectedId
			editable={canWrite}
		/>
		{#if period.unit === 'day'}
			{@const summary = model.daySummary(model.anchor)}
			<dl class="bg-card mt-3 grid grid-cols-3 divide-x rounded-xl border py-3 text-center">
				<div class="px-2">
					<dt class="text-muted-foreground text-xs">{workspace.t('ui.ws.calendar.summary_count')}</dt>
					<dd class="text-lg font-semibold tabular-nums">{summary.count}</dd>
				</div>
				<div class="px-2">
					<dt class="text-muted-foreground text-xs">{workspace.t('ui.ws.calendar.summary_time')}</dt>
					<dd class="text-lg font-semibold tabular-nums">
						{workspace.t('ui.ws.calendar.hours', {
							hours: (summary.minutes / 60).toLocaleString(workspace.i18n.locale, {
								maximumFractionDigits: 1,
							}),
						})}
					</dd>
				</div>
				<div class="px-2">
					<dt class="text-muted-foreground text-xs">{workspace.t('ui.ws.calendar.summary_open')}</dt>
					<dd class="text-lg font-semibold tabular-nums {summary.open > 0 ? 'text-amber-700 dark:text-amber-400' : ''}">
						{summary.open}
					</dd>
				</div>
			</dl>
		{/if}
	{/if}
{/snippet}

<!-- The week in the grid's corner, and the row label of the tasks due each day below it. -->
{#snippet weekCorner()}
	<div class="text-muted-foreground flex w-full flex-col justify-between px-1.5 py-2 text-[11px] font-medium">
		<span class="tabular-nums">{workspace.t('ui.ws.spitex.release.week', { week: isoWeek(model.anchor) })}</span>
		{#if dueTasks}<span>{workspace.t('ui.ws.calendar.tasks_row')}</span>{/if}
	</div>
{/snippet}

{#snippet densitySwitch()}
	<Segments
		label={workspace.t('ui.ws.calendar.density')}
		options={densityOptions}
		value={density.value}
		onchange={(next) => density.set(next, zoom)}
	/>
{/snippet}

{#snippet units()}
	<UnitSwitch units={model.units} value={period.unit} onchange={(unit) => model.setUnit(unit)} />
{/snippet}

<!-- Beside the one primary action: the other things to start from here, on a phone in the toolbar's «⋯». -->
{#snippet moreItems()}
	{#if bookingInbox}<DropdownMenu.Item onclick={() => navigate('/settings/booking?section=inbox')}>
			<Inbox class="size-4" />{workspace.t('ui.ws.booking.title')}{hours.count ? ' (' + hours.count + ')' : ''}
		</DropdownMenu.Item>{/if}
	{#if canWriteTasks && !taskBoard}<DropdownMenu.Item onclick={() => taskLayer?.create()}>
			<ListTodo class="size-4" />{workspace.t('ui.ws.command.new_task')}
		</DropdownMenu.Item>{/if}
	{#if canWrite && taskBoard}<DropdownMenu.Item onclick={() => create(model.anchor, 9 * 60, session.user?.id)}>
			<CalendarPlus class="size-4" />{workspace.t('ui.ws.command.new_appointment')}
		</DropdownMenu.Item>{/if}
	{#if ownList}<DropdownMenu.Item onclick={() => own?.print()}>
			<Printer class="size-4" />{workspace.t('ui.ws.spitex.print_plan')}
		</DropdownMenu.Item>{/if}
{/snippet}

{#snippet headerActions()}
	{#if canCreate}<Button onclick={newItem} aria-keyshortcuts="N">
			<Plus class="size-4" />{workspace.t(newLabel)}
		</Button>{/if}
	{#if hasMore}
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}<Button {...props} variant="outline" size="icon" class="relative">
						<Ellipsis class="size-4" /><span class="sr-only">{workspace.t('ui.ws.more_actions')}</span>
						{#if bookingInbox && hours.count}<span
								class="bg-primary text-primary-foreground absolute -end-1.5 -top-1.5 grid min-w-5 place-items-center rounded-full px-1 text-[11px] tabular-nums"
							>
								<span aria-hidden="true">{hours.count}</span><span class="sr-only">
									{workspace.t('ui.ws.booking.title')} ({hours.count})
								</span>
							</span>{/if}
					</Button>{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="end" class="w-60">{@render moreItems()}</DropdownMenu.Content>
		</DropdownMenu.Root>
	{/if}
{/snippet}

<svelte:head><title>{workspace.t('ui.ws.module.calendar')} · CLinks</title></svelte:head>

{#if access.displays.length === 0}
	<Forbidden />
{:else}
	<!-- A docked task window takes the right edge; the calendar moves aside instead of lying under it. -->
	<div bind:this={frame} style:padding-inline-end="{aside}px">
		<!-- The views as tabs; inside each, the period, the filters and, on a phone, the week to pick a day from. -->
		<CalendarViewTabs displays={access.displays} {model}>
			{#snippet header(views)}
				<!-- One line on a wide screen: title, views, «Neu» and «⋯»; on a phone the views span the width below. -->
				<PageHeader title={workspace.t('ui.ws.module.calendar')} {about}>
					{#snippet context()}<FieldSwitch {model} />{/snippet}
					{#snippet actions()}
						{#if wide.current}{@render views?.()}{@render headerActions()}{/if}
					{/snippet}
				</PageHeader>
				{#if !wide.current && views}<div class="mb-3">{@render views()}</div>{/if}
			{/snippet}
			{#if touring}
				<TourPlan bind:this={plan} anchor={model.anchor} ondate={(date) => period.setAnchor(date)} />
			{:else if taskBoard && tasks}
				<div class="mb-3"><CalendarFilters {model} {people} {access} /></div>
				<TaskBoard model={tasks} {people} onopen={openTask} />
			{:else}
				<CalendarToolbar
					{period}
					density={timed ? { value: density.value, onchange: (next) => density.set(next, zoom) } : undefined}
					menu={hasMore ? moreItems : undefined}
				>
					{#snippet actions()}
						<!-- As in the design: the filters at the right of the period on a wide screen. -->
						{#if !access.ownOnly}<div class="hidden min-w-0 md:block">
								<CalendarFilters {model} {people} {access} />
							</div>{/if}
					{/snippet}
				</CalendarToolbar>
				<!-- Below the period on a wide screen: how dense the grid is and which period it shows. -->
				<div class="mb-3 hidden items-center gap-2 md:flex print:hidden">
					{#if timed}{@render densitySwitch()}{/if}
					{@render units()}
					{#if timed}<div class="ms-auto">
							<AxisToggle axis={axis.value} onchange={(next) => axis.set(next)} />
						</div>{/if}
				</div>
				{#if access.ownOnly}
					<div class="mb-3 flex md:hidden">{@render units()}</div>
				{:else}
					<div class="mb-3 md:hidden">
						<CalendarFilters {model} {people} {access}>
							{#snippet lead()}{@render units()}{/snippet}
						</CalendarFilters>
					</div>
				{/if}
				{#if timed && period.unit === 'day'}
					<div class="mb-3 md:hidden">
						<div
							class="grid auto-cols-fr grid-flow-col gap-1"
							role="group"
							aria-label={workspace.t('ui.ws.calendar.view_week')}
						>
							{#each period.withoutHidden(weekDays(startOfWeek(model.anchor), 7)) as day (day)}
								{@const selected = day === model.anchor}
								{@const busy = model.on(day).length > 0}
								<button
									type="button"
									class="flex min-h-14 flex-col items-center justify-center rounded-xl border text-xs transition-colors {selected
										? 'border-primary bg-primary text-primary-foreground'
										: day === today()
											? 'border-primary/50 text-primary'
											: 'hover:bg-accent'} {isoWeekday(day) >= 6 && !selected ? 'text-muted-foreground' : ''}"
									aria-pressed={selected}
									aria-current={day === today() ? 'date' : undefined}
									aria-label={workspace.i18n.format(day, { weekday: 'long', day: 'numeric', month: 'long' })}
									onclick={() => period.setAnchor(day)}
								>
									<span>{workspace.i18n.format(day, { weekday: 'short' })}</span>
									<span class="text-sm font-semibold tabular-nums">{Number(day.slice(8))}</span>
									<span
										class="size-1 rounded-full {busy ? (selected ? 'bg-primary-foreground' : 'bg-primary') : ''}"
										aria-hidden="true"
									></span>
								</button>
							{/each}
						</div>
					</div>
				{/if}

				{#if ownList}
					<OwnVisits bind:this={own} {period} />
				{:else if ownGrid}
					<OwnVisitGrid bind:this={grid} {period} {zoom} axis={axis.value} onopen={openInList} />
				{:else}<AsyncView resource={loading} skeleton="detail">
						<!-- Tasks change the height of the day headers: wait for them too, so nothing shifts under the pointer. -->
						{#if dueTasks && tasks && loading !== tasks.resource}<AsyncView resource={tasks.resource} skeleton="detail">
								{@render views()}
							</AsyncView>{:else}{@render views()}{/if}
					</AsyncView>{/if}
			{/if}
		</CalendarViewTabs>
		<AppointmentSheet
			bind:this={sheet}
			bind:selectedId
			contacts={[...(model.resource.data?.contacts.values() ?? [])]}
			people={people.people}
			appointments={model.resource.data?.appointments ?? []}
		/>
		{#if canCreate}
			<FloatingAddButton label={workspace.t(newLabel)} onclick={newItem} />
		{/if}
	</div>
	{#if tasks}
		<TaskLayer
			bind:this={taskLayer}
			model={tasks}
			{people}
			onreserve={(width) => (reserved = width)}
			onclose={() => setQuery(page.url, { new: null })}
		/>
	{/if}
{/if}
