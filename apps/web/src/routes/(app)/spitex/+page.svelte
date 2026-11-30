<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import Wand from '@lucide/svelte/icons/wand-sparkles';
	import Printer from '@lucide/svelte/icons/printer';
	import Plus from '@lucide/svelte/icons/plus';
	import Check from '@lucide/svelte/icons/check';
	import ChartColumn from '@lucide/svelte/icons/chart-column';
	import UserPlus from '@lucide/svelte/icons/user-plus';
	import Users from '@lucide/svelte/icons/users';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import { Button } from '@clinks/ui/components/ui/button';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import ModuleGate from '#lib/components/shell/ModuleGate.svelte';
	import SpitexNav from '#lib/components/spitex/SpitexNav.svelte';
	import WeekRelease from '#lib/components/spitex/WeekRelease.svelte';
	import WeekLoadSheet from '#lib/components/spitex/WeekLoadSheet.svelte';
	import TimeGrid, { type GridColumn, type GridHandlers } from '#lib/components/calendar/TimeGrid.svelte';
	import CalendarToolbar from '#lib/components/calendar/CalendarToolbar.svelte';
	import ZoomControl from '#lib/components/calendar/ZoomControl.svelte';
	import { AxisSetting } from '#lib/features/calendar/axis.svelte';
	import { TimeZoom } from '#lib/features/calendar/zoom.svelte';
	import FloatingAddButton from '#lib/components/common/FloatingAddButton.svelte';
	import { personBadge } from '@clinks/ui/kit/avatar';
	import AppointmentSheet from '#lib/components/calendar/AppointmentSheet.svelte';
	import ContactFormSheet from '#lib/components/contacts/ContactFormSheet.svelte';
	import type { AppointmentFields } from '#lib/features/calendar/appointment-form.svelte';
	import { clientTag } from '#lib/features/spitex/clients.svelte';
	import { contactName, visitLabel } from '@clinks/domain/contacts';
	import { PlanningModel } from '#lib/features/spitex/planning.svelte';
	import { dayLoad, dayTargetMinutes, workHours } from '#lib/features/spitex/load';
	import { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import ReportDialog from '#lib/components/spitex/ReportDialog.svelte';
	import { today } from '@clinks/domain/dates';
	import type { Appointment, CalendarDate, Contact } from '@clinks/domain/types';
	import type { UserId } from '@clinks/domain/ids';
	import { href, routeQuery } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const query = routeQuery(page.url);
	const model = new PlanningModel(workspace, query.get('date') ?? undefined);
	/** People in rows and time running right reads like a tour plan; the columns view stays a choice. */
	const axis = new AxisSetting(page.url, 'horizontal');
	const zoom = new TimeZoom(workspace.platform.preferences);
	const people = new PeopleDirectory(workspace);
	let reporting = $state(false);
	let weekLoad = $state(false);
	const canWrite = $derived(workspace.session.can('spitex.write') && workspace.session.can('calendar.write'));
	const canAddClient = $derived(canWrite && workspace.session.can('contacts.write'));
	let clientSheet: ContactFormSheet;
	let grid = $state<TimeGrid>();
	const staff = $derived(people.people);
	/** Staff shown as rows; the menu «Mitarbeitende» hides the others. */
	const shown = $derived(staff.filter((person) => !model.hiddenPeople.includes(person.id)));
	const horizontal = $derived(axis.value === 'horizontal');

	function personHref(id: UserId) {
		return href(`/team/${id}?from=${encodeURIComponent('/spitex')}`);
	}
	let sheet: AppointmentSheet;
	/** The marked visit in the plan. */
	let selectedId = $state<string | null>(null);
	/** The visit being dragged inside the plan. */
	let dragging = $state<Appointment | null>(null);

	onMount(() => {
		const stop = model.resource.connect();
		const stopShortcut = workspace.registerNewAction(() => canWrite && createVisit());
		return () => {
			stop();
			stopShortcut();
		};
	});

	function createVisit(preset: Partial<AppointmentFields> = {}) {
		sheet.show(null, {
			kind: 'spitex',
			date: model.date,
			assigneeId: null,
			startTime: '08:00',
			endTime: '08:30',
			...preset,
		});
	}

	/** A new client from the open visits: right after saving, their first (still open) visit can be planned. */
	function planFirstVisit(client: Contact) {
		createVisit({ contactId: client.id });
	}

	const handlers: GridHandlers = {
		label: (visit) => (visit.assigneeId === null ? openVisitName(visit) : visitLabel(visit, clientOf(visit))),
		detail: (visit) => (visit.service ? workspace.t(`ui.ws.spitex.service.${visit.service}`) : null),
		open: (appointment) => sheet.show(appointment),
		create: () => canWrite && createVisit(),
		drop: (appointment, _date, minutes, assigneeId) =>
			model.assign(appointment, assigneeId ?? null, assigneeId === null ? null : minutes),
		resize: (appointment, times) => model.retime(appointment, times),
		color: (appointment) => people.get(appointment.assigneeId)?.avatarColor ?? '#a1a1aa',
		assignee: (appointment) => people.get(appointment.assigneeId)?.name ?? null,
		mark: (appointment) =>
			model.changedSinceRelease(appointment) ? workspace.t('ui.ws.spitex.release.changed') : null,
	};

	const columns = $derived<GridColumn[]>([
		{
			key: 'open',
			label: workspace.t('ui.ws.spitex.open_visits'),
			sublabel: workspace.t('ui.ws.spitex.count', { count: model.open.length }),
			date: model.date,
			assigneeId: null,
			appointments: model.open,
			now: model.date === today(),
		},
		...shown.map((person) => ({
			key: person.id,
			label: person.name,
			href: personHref(person.id),
			sublabel: dayLoadText(person.id),
			date: model.date,
			assigneeId: person.id,
			appointments: model.day.filter((row) => row.assigneeId === person.id),
			now: model.date === today(),
		})),
	]);

	/** «4:45 h geplant»: read out with each row, so the day's load is heard where the visits are. */
	function dayLoadText(userId: UserId) {
		const minutes = model.minutesFor(userId, model.date);
		return minutes
			? workspace.t('ui.ws.spitex.day_load', { time: workHours(minutes) })
			: workspace.t('ui.ws.spitex.day_free');
	}

	/** «Mo 23»: short enough for the whole week in one strip. */
	function dayName(day: CalendarDate) {
		return `${workspace.i18n.format(day, { weekday: 'short' }).replace(/\.$/u, '')} ${Number(day.slice(8))}`;
	}

	function weekMinutes(userId: UserId) {
		return model.week.reduce((sum, day) => sum + model.minutesFor(userId, day), 0);
	}

	function clientOf(visit: Appointment) {
		return visit.contactId ? (model.resource.data?.contacts.get(visit.contactId) ?? null) : null;
	}

	function openVisitName(visit: Appointment) {
		const client = clientOf(visit);
		return (client && contactName(client)) || workspace.t('ui.ws.spitex.no_linked_client');
	}
</script>

<svelte:head><title>{workspace.t('ui.ws.spitex.planning')} · CLinks</title></svelte:head>

{#snippet days()}
	<div
		class="bg-muted relative flex max-w-full gap-0.5 overflow-x-auto rounded-lg p-0.5 max-md:w-full"
		role="group"
		aria-label={workspace.t('ui.ws.calendar.view_week')}
	>
		{#each model.week as day (day)}
			{@const open = model.openOn(day)}
			{@const active = day === model.date}
			<button
				type="button"
				class="flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs whitespace-nowrap pointer-coarse:py-2.5 max-md:flex-1 max-md:justify-center {active
					? 'bg-background text-foreground font-semibold shadow-xs'
					: 'text-muted-foreground hover:text-foreground'}"
				onclick={() => model.setDate(day)}
				aria-pressed={active}
			>
				<span>{dayName(day)}</span>
				{#if open > 0}<span
						class="rounded bg-amber-500/15 px-1 text-[10px] font-semibold text-amber-700 tabular-nums dark:text-amber-300"
					>
						<span aria-hidden="true">{open}</span><span class="sr-only">
							{workspace.t('ui.ws.spitex.open_count', { count: open })}
						</span>
					</span>{:else}<Check class="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" /><span
						class="sr-only"
					>
						{workspace.t('ui.ws.spitex.all_assigned')}
					</span>{/if}
			</button>
		{/each}
	</div>
{/snippet}

{#snippet staffMenu()}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}<Button {...props} variant="outline" size="sm">
					<Users class="size-4" /><span class="max-2xl:sr-only">{workspace.t('ui.ws.spitex.staff')}</span>
					<span class="text-muted-foreground tabular-nums">
						{workspace.t('ui.ws.spitex.staff_shown', { shown: shown.length, total: staff.length })}
					</span>
				</Button>{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end" class="w-72">
			<DropdownMenu.Label>{workspace.t('ui.ws.spitex.staff')}</DropdownMenu.Label>
			{#each staff as person (person.id)}
				<DropdownMenu.CheckboxItem
					checked={!model.hiddenPeople.includes(person.id)}
					onCheckedChange={() => model.togglePerson(person.id)}
					closeOnSelect={false}
				>
					<span class="size-2.5 shrink-0 rounded-full" style:background-color={person.avatarColor}></span>
					<span class="truncate">{person.name}</span>
					<span class="text-muted-foreground ms-auto text-xs tabular-nums">
						{workHours(model.minutesFor(person.id, model.date))} h
					</span>
				</DropdownMenu.CheckboxItem>
			{/each}
			{#if model.hiddenPeople.length > 0}
				<DropdownMenu.Separator />
				<DropdownMenu.Item onclick={() => (model.hiddenPeople = [])}>
					{workspace.t('ui.ws.spitex.show_all')}
				</DropdownMenu.Item>
			{/if}
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{/snippet}

<!-- The day on show and its planned hours, above the row labels. -->
{#snippet corner()}
	<div class="text-muted-foreground flex w-full items-baseline justify-between gap-2 text-[11px] font-semibold">
		<span class="truncate uppercase max-sm:hidden">
			{workspace.i18n.format(model.date, { weekday: 'long', day: 'numeric', month: 'short' })}
		</span>
		<span class="uppercase sm:hidden">{dayName(model.date)}</span>
		<span class="shrink-0 tabular-nums" title={workspace.t('ui.ws.spitex.day_total')}>
			{workHours(model.dayMinutes)} h
		</span>
	</div>
{/snippet}

<!-- A row label: the open visits with their count and the automatic assignment, or a person with the day's load. -->
{#snippet rowHead(column: GridColumn)}
	{#if column.assigneeId === null}
		<div class="flex min-w-0 flex-col gap-1.5 text-start">
			<p class="flex items-center gap-1.5 text-xs font-semibold">
				<span class="truncate">{column.label}</span>
				<span class="rounded bg-amber-500/15 px-1.5 text-amber-700 tabular-nums dark:text-amber-300" aria-hidden="true">
					{model.open.length}
				</span>
				{#if canAddClient}
					<Button
						variant="ghost"
						size="icon-xs"
						class="ms-auto max-sm:hidden"
						aria-label={workspace.t('ui.ws.spitex.new_client')}
						title={workspace.t('ui.ws.spitex.new_client')}
						onclick={() => clientSheet.show(null, { tags: [clientTag] })}
					>
						<UserPlus />
					</Button>
				{/if}
			</p>
			{#if canWrite}
				<Button
					variant="outline"
					size="xs"
					class="w-full"
					disabled={model.open.length === 0}
					title={workspace.t('ui.ws.spitex.auto_assign')}
					onclick={() => model.autoAssign(shown)}
				>
					<Wand /><span class="truncate {horizontal ? 'max-sm:sr-only' : 'sr-only'}">
						{workspace.t('ui.ws.spitex.auto_assign')}
					</span>
				</Button>
			{/if}
		</div>
	{:else}
		{@const person = people.get(column.assigneeId)}
		{@const minutes = model.minutesFor(column.assigneeId!, model.date)}
		{@const load = dayLoad(minutes)}
		{@const color = person?.avatarColor ?? '#a1a1aa'}
		<div class="flex min-w-0 items-center gap-2.5 text-start">
			<span
				class="grid size-8 shrink-0 place-items-center rounded-full border-2 text-[11px] font-semibold max-sm:hidden"
				style:border-color={color}
				style:background-color="color-mix(in oklab, {color} 12%, var(--background))"
				aria-hidden="true"
			>
				{personBadge(column.label).initials}
			</span>
			<div class="min-w-0 flex-1">
				<a class="block truncate text-sm font-medium hover:underline" href={column.href}>{column.label}</a>
				<p class="text-muted-foreground flex justify-between gap-2 text-[11px] whitespace-nowrap tabular-nums">
					<span class={load.over ? 'text-destructive font-semibold' : ''}>
						{workHours(minutes)} / {workHours(dayTargetMinutes)} h
					</span>
					{#if horizontal}<span class="shrink-0 max-sm:hidden">
							{workspace.t('ui.ws.spitex.week_hours', { time: workHours(weekMinutes(column.assigneeId!)) })}
						</span>{/if}
				</p>
				<div class="bg-muted mt-1 h-1 overflow-hidden rounded-full" aria-hidden="true">
					<div
						class="h-full rounded-full"
						style:width="{load.share * 100}%"
						style:background-color={load.over ? 'var(--destructive)' : color}
					></div>
				</div>
			</div>
		</div>
	{/if}
{/snippet}

<ModuleGate module="spitex" permission="spitex.read">
	<header class="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 *:[nav]:mb-0">
		<h1 class="text-xl font-semibold tracking-tight">{workspace.t('ui.ws.module.spitex')}</h1>
		<SpitexNav />
		<div class="ms-auto flex flex-wrap items-center gap-2">
			<WeekRelease {model} {people} />
			<Button
				variant="outline"
				size="sm"
				aria-label={workspace.t('ui.ws.spitex.print_plan')}
				title={workspace.t('ui.ws.spitex.print_plan')}
				onclick={() => (reporting = true)}
			>
				<Printer class="size-4" /><span class="max-xl:hidden">{workspace.t('ui.ws.spitex.print_plan')}</span>
			</Button>
			{#if canWrite}
				<Button size="sm" class="hidden md:inline-flex" onclick={() => createVisit()} aria-keyshortcuts="N">
					<Plus class="size-4" />{workspace.t('ui.ws.spitex.new_visit')}
				</Button>
			{/if}
		</div>
	</header>

	<CalendarToolbar period={model.period} {axis} compactDayTitle status={days}>
		{#snippet actions()}
			{@render staffMenu()}
			<Button
				variant="outline"
				size="sm"
				title={workspace.t('ui.ws.spitex.week_load_button')}
				onclick={() => (weekLoad = true)}
			>
				<ChartColumn class="size-4" /><span class="max-2xl:sr-only">
					{workspace.t('ui.ws.spitex.week_load_button')}
				</span>
			</Button>
			<ZoomControl value={zoom.of(axis.value)} onstep={(direction) => grid?.stepZoom(direction)} />
		{/snippet}
	</CalendarToolbar>

	<AsyncView resource={model.resource} skeleton="detail">
		<TimeGrid
			bind:this={grid}
			{columns}
			{handlers}
			axis={axis.value}
			bind:selectedId
			bind:dragging
			editable={canWrite}
			view={{ zoom, corner, head: rowHead, labelWidth: 232 }}
		/>
	</AsyncView>
	<WeekLoadSheet bind:open={weekLoad} {model} people={shown} />
	<AppointmentSheet
		bind:this={sheet}
		bind:selectedId
		contacts={[...(model.resource.data?.contacts.values() ?? [])].filter((contact) =>
			contact.tags.includes('Klient:in'),
		)}
		people={people.people}
		appointments={model.day}
	/>
	{#if canWrite}
		<FloatingAddButton label={workspace.t('ui.ws.spitex.new_visit')} onclick={() => createVisit()} />
	{/if}
</ModuleGate>
<ContactFormSheet bind:this={clientSheet} onSaved={(client, created) => created && planFirstVisit(client)} />

<ReportDialog bind:open={reporting} anchor={model.date} people={people.people} />
