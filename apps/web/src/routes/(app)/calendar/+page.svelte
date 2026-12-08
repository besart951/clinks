<script lang="ts">
	import { CalendarBookingHours } from '#lib/features/booking/calendar-availability.svelte';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import Plus from '@lucide/svelte/icons/plus';
	import Filter from '@lucide/svelte/icons/filter';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import CalendarRange from '@lucide/svelte/icons/calendar-range';
	import Columns3 from '@lucide/svelte/icons/columns-3';
	import UsersIcon from '@lucide/svelte/icons/users';
	import * as Tabs from '@clinks/ui/components/ui/tabs';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import { Button } from '@clinks/ui/components/ui/button';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import ModuleGate from '#lib/components/shell/ModuleGate.svelte';
	import TimeGrid, { type GridColumn, type GridHandlers } from '#lib/components/calendar/TimeGrid.svelte';
	import CalendarToolbar from '#lib/components/calendar/CalendarToolbar.svelte';
	import ZoomControl from '#lib/components/calendar/ZoomControl.svelte';
	import { TimeZoom } from '#lib/features/calendar/zoom.svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import FloatingAddButton from '#lib/components/common/FloatingAddButton.svelte';
	import { AxisSetting } from '#lib/features/calendar/axis.svelte';
	import MonthGrid from '#lib/components/calendar/MonthGrid.svelte';
	import AppointmentSheet from '#lib/components/calendar/AppointmentSheet.svelte';
	import { CalendarModel, type CalendarView } from '#lib/features/calendar/calendar.svelte';
	import { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import { headingOf } from '#lib/features/calendar/appointment-heading';
	import { atTime, isoWeekday, minutesToTime, startOfWeek, today, weekDays } from '@clinks/domain/dates';
	import { appointmentKinds, type Appointment } from '@clinks/domain/types';
	import type { PartyId } from '@clinks/domain/ids';
	import { href, navigate, routeQuery, setQuery } from '#lib/navigation';
	import Inbox from '@lucide/svelte/icons/inbox';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const session = workspace.session;
	const query = routeQuery(page.url);
	const model = new CalendarModel(workspace, {
		anchor: query.get('date') ?? undefined,
		view: (query.get('view') as CalendarView | null) ?? (window.innerWidth < 768 ? 'day' : undefined),
		onview: (view) => void setQuery(page.url, { view }),
	});
	const period = model.period;
	const axis = new AxisSetting(page.url);
	/** One zoom for the grid and its controls: beside the views on a wide screen, in «⋯» on a phone. */
	const zoom = new TimeZoom(workspace.platform.preferences);
	let grid = $state<TimeGrid>();
	const wide = new MediaQuery('min-width: 48rem');
	const people = new PeopleDirectory(workspace);
	const hours = new CalendarBookingHours(workspace);
	const canWrite = $derived(session.can('calendar.write'));
	let sheet: AppointmentSheet;
	/** The appointment open in the panel, highlighted in the grid. */
	let selectedId = $state<string | null>(null);

	onMount(() => {
		const stop = model.resource.connect();
		void workspace.run(() => hours.load());
		const stopShortcut = workspace.registerNewAction(() => canWrite && create(model.anchor, 9 * 60, session.user?.id));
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
			if (appointment) sheet.show(appointment);
		}
	}

	function create(
		date: string,
		minutes: number,
		assigneeId: Appointment['assigneeId'] | undefined,
		partyId: PartyId | null = null,
	) {
		sheet.show(null, {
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
		open: (appointment) => sheet.show(appointment),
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
		if (model.view === 'resources') {
			const staff = people.people.filter((person) => !model.hiddenPeople.includes(person.id));
			return [
				...staff.map((person) => ({
					key: person.id,
					label: person.name,
					href: href(`/team/${person.id}?from=${encodeURIComponent('/calendar?view=resources')}`),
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
				model.view === 'week' && period.shownDays.length > 1
					? {
							label: workspace.t('ui.ws.calendar.hide_day', {
								day: workspace.i18n.format(day, { weekday: 'short' }),
							}),
							run: () => period.hideWeekday(isoWeekday(day)),
						}
					: undefined,
			sublabel: model.view === 'day' ? workspace.i18n.format(day, { month: 'long', year: 'numeric' }) : undefined,
			date: day,
			appointments: model.on(day),
			bands: hours.bands(day),
			highlight: day === today(),
		}));
	});

	function changeView(view: string) {
		model.setView(view as CalendarView);
	}

	const views = [
		{ value: 'day', label: 'ui.ws.calendar.view_day', icon: CalendarDays },
		{ value: 'week', label: 'ui.ws.calendar.view_week', icon: Columns3 },
		{ value: 'month', label: 'ui.ws.calendar.view_month', icon: CalendarRange },
		{ value: 'resources', label: 'ui.ws.calendar.view_resources', icon: UsersIcon },
	] as const;

	const bookingInbox = $derived(session.hasModule('physio') && (canWrite || session.can('booking.manage')));

	/** Filters that hide something, for the badge on the button. */
	const filterCount = $derived(model.hiddenPeople.length + model.hiddenKinds.length + (model.showOpen ? 0 : 1));

	function openDay(date: string) {
		period.setAnchor(date);
		changeView('day');
	}
</script>

{#snippet filterMenu()}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}<Button {...props} variant="outline" size="sm" class="max-md:size-11 max-md:px-0">
					<Filter class="size-4" /><span class="max-md:sr-only">
						{workspace.t('ui.filter')}
					</span>{#if filterCount > 0}<span
							class="bg-primary text-primary-foreground grid min-w-5 place-items-center rounded-full px-1 text-[11px] tabular-nums"
						>
							{filterCount}<span class="sr-only">{workspace.t('ui.ws.calendar.filters_active')}</span>
						</span>{/if}
				</Button>{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end" class="w-60">
			<DropdownMenu.Label>{workspace.t('ui.ws.calendar.people')}</DropdownMenu.Label>
			{#each people.people as person (person.id)}
				<DropdownMenu.CheckboxItem
					checked={!model.hiddenPeople.includes(person.id)}
					onCheckedChange={() => model.togglePerson(person.id)}
					closeOnSelect={false}
				>
					<span class="size-2.5 rounded-full" style:background-color={person.avatarColor}></span>{person.name}
				</DropdownMenu.CheckboxItem>
			{/each}
			<DropdownMenu.CheckboxItem bind:checked={model.showOpen} closeOnSelect={false}>
				{workspace.t('ui.ws.calendar.open')}
			</DropdownMenu.CheckboxItem>
			<DropdownMenu.Separator />
			<DropdownMenu.Label>{workspace.t('ui.ws.calendar.kind')}</DropdownMenu.Label>
			{#each appointmentKinds as kind (kind)}
				<DropdownMenu.CheckboxItem
					checked={!model.hiddenKinds.includes(kind)}
					onCheckedChange={() => model.toggleKind(kind)}
					closeOnSelect={false}
				>
					{workspace.t(`ui.ws.calendar.kind_${kind}`)}
				</DropdownMenu.CheckboxItem>
			{/each}
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{/snippet}

{#snippet headerActions()}
	{#if bookingInbox}
		<Button variant="outline" class="min-h-11 whitespace-normal" href={href('/settings/booking?section=inbox')}>
			{workspace.t('ui.ws.booking.title')}{hours.count ? ' (' + hours.count + ')' : ''}
		</Button>
	{/if}
	{#if canWrite}<Button onclick={() => create(model.anchor, 9 * 60, session.user?.id)} aria-keyshortcuts="N">
			<Plus class="size-4" />{workspace.t('ui.ws.command.new_appointment')}
		</Button>{/if}
{/snippet}

<svelte:head><title>{workspace.t('ui.ws.module.calendar')} · CLinks</title></svelte:head>

<ModuleGate permission="calendar.read">
	<!-- On a phone the screen belongs to the calendar: no description, the booking inbox in «⋯». -->
	<PageHeader
		title={workspace.t('ui.ws.module.calendar')}
		description={wide.current ? workspace.t('ui.ws.calendar.page_text') : undefined}
		actions={wide.current ? headerActions : undefined}
		help={canWrite
			? workspace.t(axis.value === 'horizontal' ? 'ui.ws.calendar.hint_horizontal' : 'ui.ws.calendar.hint')
			: undefined}
	/>

	<!-- Phones: views across the width; the toolbar's period below, then the week to pick a day from. -->
	<div class="mb-2 md:hidden">
		<div
			class="bg-muted grid grid-cols-4 gap-1 rounded-xl p-1"
			role="group"
			aria-label={workspace.t('ui.ws.calendar.views')}
		>
			{#each views as view (view.value)}
				<button
					type="button"
					class="flex min-h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors pointer-coarse:min-h-11 {model.view ===
					view.value
						? 'bg-background text-foreground shadow-sm'
						: 'text-muted-foreground hover:text-foreground'}"
					aria-pressed={model.view === view.value}
					onclick={() => changeView(view.value)}
				>
					<view.icon class="size-4" />{workspace.t(view.label)}
				</button>
			{/each}
		</div>
	</div>

	<CalendarToolbar
		{period}
		axis={model.view === 'month' ? undefined : axis}
		zoom={model.view === 'month'
			? undefined
			: { value: zoom.of(axis.value), onstep: (direction) => grid?.stepZoom(direction) }}
	>
		{#snippet menu()}{#if bookingInbox}<DropdownMenu.Item onclick={() => navigate('/settings/booking?section=inbox')}>
					<Inbox class="size-4" />{workspace.t('ui.ws.booking.title')}{hours.count ? ' (' + hours.count + ')' : ''}
				</DropdownMenu.Item>{/if}{/snippet}
		{#snippet actions()}
			{@render filterMenu()}
			{#if model.view !== 'month'}<div class="hidden md:flex">
					<ZoomControl value={zoom.of(axis.value)} onstep={(direction) => grid?.stepZoom(direction)} />
				</div>{/if}
			<Tabs.Root value={model.view} onValueChange={changeView} class="hidden md:flex">
				<Tabs.List>
					<Tabs.Trigger value="day">{workspace.t('ui.ws.calendar.view_day')}</Tabs.Trigger>
					<Tabs.Trigger value="week">{workspace.t('ui.ws.calendar.view_week')}</Tabs.Trigger>
					<Tabs.Trigger value="month">{workspace.t('ui.ws.calendar.view_month')}</Tabs.Trigger>
					<Tabs.Trigger value="resources">{workspace.t('ui.ws.calendar.view_resources')}</Tabs.Trigger>
				</Tabs.List>
			</Tabs.Root>
		{/snippet}
	</CalendarToolbar>
	{#if model.view === 'day' || model.view === 'resources'}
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

	<AsyncView resource={model.resource} skeleton="detail">
		{#if model.view === 'month'}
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
			{#if model.view === 'day' || model.view === 'resources'}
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
							class="text-lg font-semibold tabular-nums {summary.open > 0 ? 'text-amber-700 dark:text-amber-400' : ''}"
						>
							{summary.open}
						</dd>
					</div>
				</dl>
			{/if}
		{/if}
	</AsyncView>
	<AppointmentSheet
		bind:this={sheet}
		bind:selectedId
		contacts={[...(model.resource.data?.contacts.values() ?? [])]}
		people={people.people}
		appointments={model.resource.data?.appointments ?? []}
	/>
	{#if canWrite}
		<FloatingAddButton
			label={workspace.t('ui.ws.command.new_appointment')}
			onclick={() => create(model.anchor, 9 * 60, session.user?.id)}
		/>
	{/if}
</ModuleGate>
