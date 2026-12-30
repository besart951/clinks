<script lang="ts">
	import { onMount } from 'svelte';
	import { page as route } from '$app/state';
	import { MediaQuery } from 'svelte/reactivity';
	import { innerWidth } from 'svelte/reactivity/window';
	import { isoWeek } from '@clinks/domain/dates';
	import type { CalendarDate } from '@clinks/domain/records';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import Forbidden from '#lib/components/common/Forbidden.svelte';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import Segments from '#lib/components/common/Segments.svelte';
	import AgendaList from '#lib/components/calendar/AgendaList.svelte';
	import AppointmentBoard from '#lib/components/calendar/AppointmentBoard.svelte';
	import AppointmentSheet from '#lib/components/calendar/AppointmentSheet.svelte';
	import AxisToggle from '#lib/components/calendar/AxisToggle.svelte';
	import CalendarActions from '#lib/components/calendar/CalendarActions.svelte';
	import CalendarFilters from '#lib/components/calendar/CalendarFilters.svelte';
	import CalendarToolbar from '#lib/components/calendar/CalendarToolbar.svelte';
	import CalendarViewTabs from '#lib/components/calendar/CalendarViewTabs.svelte';
	import DaySummary from '#lib/components/calendar/DaySummary.svelte';
	import FieldSwitch from '#lib/components/calendar/FieldSwitch.svelte';
	import MonthGrid from '#lib/components/calendar/MonthGrid.svelte';
	import TaskChips from '#lib/components/calendar/TaskChips.svelte';
	import TimeGrid from '#lib/components/calendar/TimeGrid.svelte';
	import UnitSwitch from '#lib/components/calendar/UnitSwitch.svelte';
	import WeekStrip from '#lib/components/calendar/WeekStrip.svelte';
	import TaskBoard from '#lib/components/planner/TaskBoard.svelte';
	import TaskLayer from '#lib/components/planner/TaskLayer.svelte';
	import OwnVisitGrid from '#lib/components/spitex/OwnVisitGrid.svelte';
	import OwnVisits from '#lib/components/spitex/OwnVisits.svelte';
	import TourPlan from '#lib/components/spitex/TourPlan.svelte';
	import { CalendarPage } from '#lib/features/calendar/calendar-page.svelte';
	import type { GridColumn } from '#lib/features/calendar/grid-types';
	import { densities } from '#lib/features/calendar/zoom.svelte';
	import { provideVisitPanel } from '#lib/features/calendar/visit-panel';
	import { setQuery } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	let sheet = $state<AppointmentSheet>();
	let taskLayer = $state<TaskLayer>();
	let plan = $state<TourPlan>();
	let own = $state<OwnVisits>();
	provideVisitPanel((visit) => sheet?.show(visit));
	const page = new CalendarPage(workspace, route, {
		show: (appointment, draft) => sheet?.show(appointment, draft),
		newVisit: () => plan?.createVisit(),
		newTask: () => taskLayer?.create(),
		openTask: (task) => taskLayer?.open(task),
	});
	const { model, period, axis, zoom, density, people, tasks, handlers, selection, access } = page;
	const wide = new MediaQuery('min-width: 48rem');
	const densityOptions = $derived(
		densities.map((value) => ({ value, label: workspace.t(`ui.ws.calendar.density_${value}`) })),
	);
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
		const stop = page.connect();
		const stopShortcut = workspace.shortcuts.registerNewAction(() => page.newItem());
		return () => {
			stop();
			stopShortcut();
		};
	});
</script>

{#snippet dayTasks(date: CalendarDate, limit: number)}
	{#if tasks}<TaskChips tasks={tasks.due(date)} onopen={(task) => page.openTask(task)} {limit} />{/if}
{/snippet}
{#snippet columnTasks(column: GridColumn)}{@render dayTasks(column.date, 3)}{/snippet}
{#snippet monthTasks(date: CalendarDate)}{@render dayTasks(date, 2)}{/snippet}

{#snippet views()}
	{#if model.display === 'board'}
		<AppointmentBoard {model} {handlers} open={access.kinds.includes('spitex')} />
	{:else if page.listing}
		<AgendaList anchor={model.anchor} days={page.agenda} {handlers} ontask={(task) => page.openTask(task)} />
	{:else if page.month}
		<MonthGrid
			bind:selectedId={selection.selectedId}
			days={period.shownDays}
			anchor={model.anchor}
			handlers={{
				appointmentsOn: (date) => model.on(date),
				color: handlers.color,
				label: handlers.label,
				open: handlers.open,
				day: (date) => page.openDay(date),
				hideWeekday: (weekday) => period.hideWeekday(weekday),
				allDay: page.dueTasks ? monthTasks : undefined,
			}}
		/>
	{:else}
		<TimeGrid
			columns={page.columns}
			{handlers}
			view={{
				axis: axis.value,
				editable: page.canWrite,
				zoom,
				density: density.value,
				corner: page.team ? undefined : weekCorner,
				allDay: page.dueTasks ? columnTasks : undefined,
			}}
			{selection}
		/>
		{#if period.unit === 'day'}<DaySummary summary={model.daySummary(model.anchor)} />{/if}
	{/if}
{/snippet}

<!-- The week in the grid's corner, and the row label of the tasks due each day below it. -->
{#snippet weekCorner()}
	<div class="text-muted-foreground flex w-full flex-col justify-between px-1.5 py-2 text-[11px] font-medium">
		<span class="tabular-nums">{workspace.t('ui.ws.spitex.release.week', { week: isoWeek(model.anchor) })}</span>
		{#if page.dueTasks}<span>{workspace.t('ui.ws.calendar.tasks_row')}</span>{/if}
	</div>
{/snippet}

{#snippet units()}
	<UnitSwitch units={model.units} value={period.unit} onchange={(unit) => model.setUnit(unit)} />
{/snippet}

<!-- Beside the one primary action: the other things to start from here, on a phone in the toolbar's «⋯». -->
{#snippet moreItems()}<CalendarActions {page} mode="menu" onprint={() => own?.print()} />{/snippet}

<svelte:head><title>{workspace.t('ui.ws.module.calendar')} · CLinks</title></svelte:head>

{#if access.displays.length === 0}
	<Forbidden />
{:else}
	<!-- A docked task window takes the right edge; the calendar moves aside instead of lying under it. -->
	<div bind:this={frame} style:padding-inline-end="{aside}px">
		<!-- The views as tabs; inside each, the period, the filters and, on a phone, the week to pick a day from. -->
		<CalendarViewTabs displays={access.displays} {model}>
			{#snippet header(views)}
				<!-- The own plan has room for its two views beside the heading, even on a phone. -->
				{@const inlineViews = wide.current || access.ownOnly}
				<PageHeader title={workspace.t('ui.ws.module.calendar')} about={page.about}>
					{#snippet context()}<FieldSwitch {model} />{/snippet}
					{#snippet actions()}
						{#if inlineViews}{@render views?.()}{/if}
						{#if wide.current || page.canCreate}
							<div class="flex max-w-full flex-wrap items-center gap-2 empty:hidden">
								<CalendarActions {page} mode={wide.current ? 'full' : 'compact'} onprint={() => own?.print()} />
							</div>
						{/if}
					{/snippet}
				</PageHeader>
				{#if !inlineViews && views}<div class="mb-3">{@render views()}</div>{/if}
			{/snippet}
			{#if page.touring}
				<TourPlan bind:this={plan} anchor={model.anchor} ondate={(date) => period.setAnchor(date)} />
			{:else if page.taskBoard && tasks}
				<div class="mb-3"><CalendarFilters {model} {people} {access} /></div>
				<TaskBoard model={tasks} {people} onopen={(task) => page.openTask(task)} />
			{:else}
				<CalendarToolbar
					{period}
					options={{
						density: page.timed ? { value: density.value, onchange: (next) => density.set(next, zoom) } : undefined,
					}}
					menu={page.hasMore ? moreItems : undefined}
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
					{#if page.timed}<Segments
							label={workspace.t('ui.ws.calendar.density')}
							options={densityOptions}
							value={density.value}
							onchange={(next) => density.set(next, zoom)}
						/>{/if}
					{@render units()}
					{#if page.timed}<div class="ms-auto">
							<AxisToggle axis={axis.value} onchange={(next) => axis.set(next)} />
						</div>{/if}
				</div>
				{#if access.ownOnly}
					<div class="mb-2 flex md:hidden">{@render units()}</div>
				{:else}
					<div class="mb-3 md:hidden">
						<CalendarFilters {model} {people} {access}>
							{#snippet lead()}{@render units()}{/snippet}
						</CalendarFilters>
					</div>
				{/if}
				{#if page.timed && period.unit === 'day'}<div class="mb-3 md:hidden"><WeekStrip {model} /></div>{/if}

				{#if page.ownList}
					<OwnVisits bind:this={own} {period} />
				{:else if page.ownGrid}
					<OwnVisitGrid {period} {zoom} axis={axis.value} onopen={(date) => page.openInList(date)} />
				{:else}<AsyncView resource={page.loading} skeleton="detail">
						<!-- Tasks change the height of the day headers: wait for them too, so nothing shifts under the pointer. -->
						{#if page.dueTasks && tasks && page.loading !== tasks.resource}<AsyncView
								resource={tasks.resource}
								skeleton="detail"
							>
								{@render views()}
							</AsyncView>{:else}{@render views()}{/if}
					</AsyncView>{/if}
			{/if}
		</CalendarViewTabs>
		<AppointmentSheet
			bind:this={sheet}
			bind:selectedId={selection.selectedId}
			contacts={[...(model.resource.data?.contacts.values() ?? [])]}
			people={people.people}
			appointments={model.resource.data?.appointments ?? []}
		/>
	</div>
	{#if tasks}
		<TaskLayer
			bind:this={taskLayer}
			model={tasks}
			{people}
			onreserve={(width) => (reserved = width)}
			onclose={() => setQuery(route.url, { new: null })}
		/>
	{/if}
{/if}
