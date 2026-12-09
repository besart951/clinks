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
	import AgendaList from '#lib/components/calendar/AgendaList.svelte';
	import Printer from '@lucide/svelte/icons/printer';
	import Forbidden from '#lib/components/common/Forbidden.svelte';
	import ZoomControl from '#lib/components/calendar/ZoomControl.svelte';
	import { TimeZoom } from '#lib/features/calendar/zoom.svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import FloatingAddButton from '#lib/components/common/FloatingAddButton.svelte';
	import { AxisSetting } from '#lib/features/calendar/axis.svelte';
	import MonthGrid from '#lib/components/calendar/MonthGrid.svelte';
	import AppointmentSheet from '#lib/components/calendar/AppointmentSheet.svelte';
	import { CalendarModel } from '#lib/features/calendar/calendar.svelte';
	import {
		calendarAccess,
		calendarQuery,
		readCalendarState,
		rememberedViewKey,
	} from '#lib/features/calendar/calendar-views';
	import { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import { headingOf } from '#lib/features/calendar/appointment-heading';
	import { atTime, isoWeekday, minutesToTime, startOfWeek, today, weekDays } from '@clinks/domain/dates';
	import type { Appointment } from '@clinks/domain/types';
	import type { PartyId } from '@clinks/domain/ids';
	import { href, navigate, routeQuery, setQuery } from '#lib/navigation';
	import Inbox from '@lucide/svelte/icons/inbox';
	import { useWorkspace } from '#lib/workspace.svelte';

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
			remembered: preferences.read<{ display?: string; unit?: string } | null>(rememberedViewKey, null),
			phone: window.innerWidth < 768,
			ownOnly: access.ownOnly,
		}),
		onchange: (state) => {
			preferences.write(rememberedViewKey, { display: state.display, unit: state.unit });
			void setQuery(page.url, calendarQuery(state));
		},
	});
	const period = model.period;
	const axis = new AxisSetting(page.url);
	/** One zoom for the grid and its controls: beside the views on a wide screen, in «⋯» on a phone. */
	const zoom = new TimeZoom(workspace.platform.preferences);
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

	onMount(() => {
		// Without the calendar only one's own released visits load, in their own view.
		const stop = session.can('calendar.read') ? model.resource.connect() : () => {};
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
		if (query.get('new') === '1' && canWrite) {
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
		color: (appointment) => people.get(appointment.assigneeId)?.avatarColor ?? '#a1a1aa',
		assignee: (appointment) => people.get(appointment.assigneeId)?.name ?? null,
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
		})),
	);
	/** A visit also needs the right to plan Spitex. */
	const canCreate = $derived(canWrite && (!touring || session.can('spitex.write')));

	/** «Neu» and the N key: a visit in the tour plan, an appointment everywhere else. */
	function newItem() {
		if (!canCreate) return;
		if (touring) plan?.createVisit();
		else create(model.anchor, 9 * 60, session.user?.id);
	}
	/** The month as a grid of days. */
	const month = $derived(model.display === 'calendar' && period.unit === 'month');
	/** A time grid: a day or a week of the calendar, or the team's day. */
	const timed = $derived(!month && !listing);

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

{#snippet units()}
	<UnitSwitch units={model.units} value={period.unit} onchange={(unit) => model.setUnit(unit)} />
{/snippet}

{#snippet headerActions()}
	{#if bookingInbox}
		<Button variant="outline" class="min-h-11 whitespace-normal" href={href('/settings/booking?section=inbox')}>
			{workspace.t('ui.ws.booking.title')}{hours.count ? ' (' + hours.count + ')' : ''}
		</Button>
	{/if}
	{#if canCreate}<Button onclick={newItem} aria-keyshortcuts="N">
			<Plus class="size-4" />{workspace.t(touring ? 'ui.ws.spitex.new_visit' : 'ui.ws.command.new_appointment')}
		</Button>{/if}
{/snippet}

<svelte:head><title>{workspace.t('ui.ws.module.calendar')} · CLinks</title></svelte:head>

{#if access.displays.length === 0}
	<Forbidden />
{:else}
	<!-- On a phone the screen belongs to the calendar: no description, the booking inbox in «⋯». -->
	<PageHeader
		title={workspace.t('ui.ws.module.calendar')}
		description={wide.current
			? workspace.t(access.ownOnly ? 'ui.ws.visits.text' : 'ui.ws.calendar.page_text')
			: undefined}
		actions={wide.current ? headerActions : undefined}
		help={canWrite
			? workspace.t(axis.value === 'horizontal' ? 'ui.ws.calendar.hint_horizontal' : 'ui.ws.calendar.hint')
			: undefined}
	/>

	<!-- The views as tabs; inside each, the period, the filters and, on a phone, the week to pick a day from. -->
	<CalendarViewTabs displays={access.displays} value={model.display} onchange={(display) => model.setDisplay(display)}>
		{#if touring}
			<TourPlan bind:this={plan} anchor={model.anchor} ondate={(date) => period.setAnchor(date)} />
		{:else}
			<CalendarToolbar
				{period}
				axis={timed ? axis : undefined}
				zoom={timed ? { value: zoom.of(axis.value), onstep: (direction) => grid?.stepZoom(direction) } : undefined}
			>
				{#snippet menu()}{#if bookingInbox}<DropdownMenu.Item
							onclick={() => navigate('/settings/booking?section=inbox')}
						>
							<Inbox class="size-4" />{workspace.t('ui.ws.booking.title')}{hours.count ? ' (' + hours.count + ')' : ''}
						</DropdownMenu.Item>{/if}{#if ownList}<DropdownMenu.Item onclick={() => own?.print()}>
							<Printer class="size-4" />{workspace.t('ui.ws.spitex.print_plan')}
						</DropdownMenu.Item>{/if}{/snippet}
				{#snippet actions()}
					{#if timed}<div class="hidden md:flex">
							<ZoomControl value={zoom.of(axis.value)} onstep={(direction) => grid?.stepZoom(direction)} />
						</div>{/if}
					<div class="hidden md:flex">{@render units()}</div>
				{/snippet}
			</CalendarToolbar>
			{#if access.ownOnly}
				<div class="mb-3 flex md:hidden">{@render units()}</div>
			{:else}
				<CalendarFilters {model} {people} kinds={access.kinds}>
					{#snippet lead()}<div class="flex md:hidden">{@render units()}</div>{/snippet}
				</CalendarFilters>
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
			{:else}<AsyncView resource={model.resource} skeleton="detail">
					{#if listing}
						<AgendaList days={agenda} {handlers} />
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
							}}
						/>
					{:else}
						<TimeGrid
							bind:this={grid}
							{columns}
							{handlers}
							view={{ zoom }}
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
											hours: (summary.minutes / 60).toLocaleString(workspace.i18n.locale, { maximumFractionDigits: 1 }),
										})}
									</dd>
								</div>
								<div class="px-2">
									<dt class="text-muted-foreground text-xs">{workspace.t('ui.ws.calendar.summary_open')}</dt>
									<dd
										class="text-lg font-semibold tabular-nums {summary.open > 0
											? 'text-amber-700 dark:text-amber-400'
											: ''}"
									>
										{summary.open}
									</dd>
								</div>
							</dl>
						{/if}
					{/if}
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
		<FloatingAddButton
			label={workspace.t(touring ? 'ui.ws.spitex.new_visit' : 'ui.ws.command.new_appointment')}
			onclick={newItem}
		/>
	{/if}
{/if}
