<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import Wand from '@lucide/svelte/icons/wand-sparkles';
	import Printer from '@lucide/svelte/icons/printer';
	import Plus from '@lucide/svelte/icons/plus';
	import Check from '@lucide/svelte/icons/check';
	import ChartColumn from '@lucide/svelte/icons/chart-column';
	import Users from '@lucide/svelte/icons/users';
	import * as Card from '@clinks/ui/components/ui/card';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import Grip from '@lucide/svelte/icons/grip-vertical';
	import Pencil from '@lucide/svelte/icons/pencil';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import VisitBoard from '#lib/components/spitex/VisitBoard.svelte';
	import { firstFreeStart } from '@clinks/domain/scheduling';
	import { Button } from '@clinks/ui/components/ui/button';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import ModuleGate from '#lib/components/shell/ModuleGate.svelte';
	import SpitexNav from '#lib/components/spitex/SpitexNav.svelte';
	import WeekRelease from '#lib/components/spitex/WeekRelease.svelte';
	import WeekLoadSheet from '#lib/components/spitex/WeekLoadSheet.svelte';
	import TimeGrid, { type GridColumn, type GridHandlers } from '#lib/components/calendar/TimeGrid.svelte';
	import CalendarToolbar from '#lib/components/calendar/CalendarToolbar.svelte';
	import PlanList from '#lib/components/spitex/PlanList.svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { AxisSetting } from '#lib/features/calendar/axis.svelte';
	import { TimeZoom } from '#lib/features/calendar/zoom.svelte';
	import FloatingAddButton from '#lib/components/common/FloatingAddButton.svelte';
	import { personBadge } from '@clinks/ui/kit/avatar';
	import AppointmentSheet from '#lib/components/calendar/AppointmentSheet.svelte';
	import ContactFormSheet from '#lib/components/contacts/ContactFormSheet.svelte';
	import type { AppointmentFields } from '#lib/features/calendar/appointment-form.svelte';
	import type { Party } from '@clinks/domain/party';
	import { PlanningModel } from '#lib/features/spitex/planning.svelte';
	import { headingOf } from '#lib/features/calendar/appointment-heading';
	import { dayLoad, dayTargetMinutes, workHours, visitCount } from '#lib/features/spitex/load';
	import { PlanLayout, labelLimits, openRowLimits } from '#lib/features/spitex/plan-layout.svelte';
	import ResizeHandle from '@clinks/ui/kit/ResizeHandle.svelte';
	import * as Tooltip from '@clinks/ui/components/ui/tooltip';
	import { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import ReportDialog from '#lib/components/spitex/ReportDialog.svelte';
	import { today } from '@clinks/domain/dates';
	import type { Appointment, CalendarDate } from '@clinks/domain/types';
	import type { UserId } from '@clinks/domain/ids';
	import { href, routeQuery } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const query = routeQuery(page.url);
	const model = new PlanningModel(workspace, query.get('date') ?? undefined);
	/** People in rows and time running right reads like a tour plan; the columns view stays a choice. */
	const axis = new AxisSetting(page.url, 'horizontal');
	const zoom = new TimeZoom(workspace.platform.preferences);
	const layout = new PlanLayout(workspace.platform.preferences);
	const people = new PeopleDirectory(workspace);
	let reporting = $state(false);
	let weekLoad = $state(false);
	const canWrite = $derived(workspace.session.can('spitex.write') && workspace.session.can('calendar.write'));
	const canAddClient = $derived(canWrite && workspace.session.can('contacts.write'));
	const canEditClients = $derived(workspace.session.can('contacts.write'));
	let clientSheet: ContactFormSheet;
	let grid = $state<TimeGrid>();
	const staff = $derived(people.people);
	/** Staff shown as rows; the menu «Mitarbeitende» hides the others. */
	const shown = $derived(staff.filter((person) => !model.hiddenPeople.includes(person.id)));
	const horizontal = $derived(axis.value === 'horizontal');
	/** A phone lists each person's visits instead of squeezing them into a time grid. */
	const wide = new MediaQuery('min-width: 48rem');

	function personHref(id: UserId) {
		return href(`/team/${id}?from=${encodeURIComponent('/spitex')}`);
	}
	let sheet: AppointmentSheet;
	/** The marked visit in the plan. */
	let selectedId = $state<string | null>(null);
	/** The visit being dragged, from the list or inside the plan. */
	let dragging = $state<Appointment | null>(null);
	/** The open visit pointed at in the list: the plan shows its arrival window. */
	let pointedVisit = $state<Appointment | null>(null);

	/** Drags the whole card, not just the handle, so the drag image shows what is being assigned. */
	function startDrag(event: DragEvent, visit: Appointment) {
		const card = (event.currentTarget as HTMLElement).closest('li');
		if (card) event.dataTransfer?.setDragImage(card, 16, 16);
		event.dataTransfer?.setData('text/plain', visit.id);
		dragging = visit;
		pointedVisit = null;
	}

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
	function planFirstVisit(client: Party) {
		createVisit({ partyId: client.id });
	}

	const handlers: GridHandlers = {
		label: (visit) =>
			visit.assigneeId === null ? openVisitName(visit) : headingOf(workspace, visit, clientOf(visit)?.name).name,
		detail: (visit) => headingOf(workspace, visit, clientOf(visit)?.name).detail,
		open: (appointment) => sheet.show(appointment),
		create: () => canWrite && createVisit(),
		drop: (appointment, _date, minutes, assigneeId) => {
			if (appointment.reserveState && appointment.assigneeId !== (assigneeId ?? null))
				return sheet.showReserve(appointment);
			return model.assign(appointment, assigneeId ?? null, assigneeId === null ? null : minutes);
		},
		resize: (appointment, times) => model.retime(appointment, times),
		color: (appointment) => people.get(appointment.assigneeId)?.avatarColor ?? '#a1a1aa',
		assignee: (appointment) => people.get(appointment.assigneeId)?.name ?? null,
		mark: (appointment) =>
			[
				appointment.reserveState
					? workspace.t(appointment.reserveState === 'open' ? 'ui.ws.reserve.open' : 'ui.ws.reserve.confirmed')
					: null,
				model.changedSinceRelease(appointment) ? workspace.t('ui.ws.spitex.release.changed') : null,
			]
				.filter(Boolean)
				.join(' · ') || null,
	};

	const columns = $derived<GridColumn[]>([
		{
			key: 'open',
			label: workspace.t('ui.ws.spitex.open_visits'),
			sublabel: visitCount(workspace, model.open.length),
			date: model.date,
			assigneeId: null,
			appointments: model.open,
			now: model.date === today(),
			size: layout.openHeight,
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

	function assignTo(visit: Appointment, assigneeId: UserId) {
		const start = firstFreeStart(visit, model.date, assigneeId, model.day);
		if (!start) {
			void model.assign(visit, assigneeId, null);
			return;
		}
		const date = new Date(start);
		void model.assign(visit, assigneeId, date.getHours() * 60 + date.getMinutes());
	}

	/** Staff for «Zuweisen»: whoever has the earliest free start first, those without room last. */
	function candidates(visit: Appointment) {
		return staff
			.map((person) => ({ person, slot: firstFreeStart(visit, model.date, person.id, model.day) }))
			.sort((left, right) =>
				left.slot && right.slot ? left.slot.localeCompare(right.slot) : left.slot ? -1 : right.slot ? 1 : 0,
			);
	}

	function windowLabel(visit: Appointment) {
		return visit.arrivalWindow
			? `${visit.arrivalWindow.from}–${visit.arrivalWindow.to}`
			: workspace.i18n.time(visit.start);
	}

	function clientOf(visit: Appointment) {
		return visit.partyId ? (model.resource.data?.parties.get(visit.partyId) ?? null) : null;
	}

	function openVisitName(visit: Appointment) {
		return clientOf(visit)?.name || workspace.t('ui.ws.spitex.no_linked_client');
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
			{#snippet child({ props })}<Button {...props} variant="outline" size="sm" class="max-md:h-11">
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

<!-- The day on show and its planned hours, above the row labels; just the hours when the column is narrow. -->
{#snippet corner(width: number)}
	<div class="text-muted-foreground flex w-full items-baseline justify-between gap-2 text-[11px] font-semibold">
		{#if PlanLayout.detail(width) === 'full'}
			<span class="truncate uppercase max-sm:hidden">
				{workspace.i18n.format(model.date, { weekday: 'long', day: 'numeric', month: 'short' })}
			</span>
			<span class="uppercase sm:hidden">{dayName(model.date)}</span>
		{:else if PlanLayout.detail(width) === 'short'}
			<span class="uppercase">{dayName(model.date)}</span>
		{/if}
		<span class="shrink-0 tabular-nums" title={workspace.t('ui.ws.spitex.day_total')}>
			{workHours(model.dayMinutes)} h
		</span>
	</div>
{/snippet}

<!--
	A row label: the open visits with their count and the automatic assignment, or a person with the day's load. The
	narrower the column, the less it shows; what is left out appears on hover or focus.
-->
{#snippet rowHead(column: GridColumn, width: number)}
	{@const detail = horizontal ? PlanLayout.detail(width) : 'short'}
	{#if column.assigneeId === null}
		<div class="flex min-w-0 flex-col gap-1.5 text-start {detail === 'avatar' ? 'items-center' : ''}">
			<p class="flex items-center gap-1.5 text-xs font-semibold">
				<span class="truncate {detail === 'avatar' ? 'sr-only' : ''}">{column.label}</span>
				<span
					class="rounded bg-amber-500/15 px-1.5 text-amber-700 tabular-nums dark:text-amber-300"
					title={visitCount(workspace, model.open.length)}
					aria-hidden="true"
				>
					{model.open.length}
				</span>
			</p>
			{#if canWrite}
				<Button
					variant="outline"
					size={detail === 'avatar' ? 'icon-xs' : 'xs'}
					class={detail === 'avatar' ? '' : 'w-full'}
					disabled={model.assignableOpen.length === 0}
					title={workspace.t('ui.ws.spitex.auto_assign')}
					onclick={() => model.autoAssign(shown)}
				>
					<Wand /><span class="truncate {detail === 'full' ? 'max-sm:sr-only' : 'sr-only'}">
						{workspace.t('ui.ws.spitex.auto_assign')}
					</span>
				</Button>
			{/if}
		</div>
		{#if horizontal}
			<ResizeHandle
				orientation="horizontal"
				label={workspace.t('ui.ws.spitex.resize_open_row')}
				controls="spitex-plan"
				value={layout.openHeight}
				min={openRowLimits.min}
				max={openRowLimits.max}
				onresize={(height) => layout.resizeOpenRow(height)}
				oncommit={() => layout.save()}
				class="print:hidden"
			/>
		{/if}
	{:else}
		{@const person = people.get(column.assigneeId)}
		{@const minutes = model.minutesFor(column.assigneeId!, model.date)}
		{@const load = dayLoad(minutes)}
		{@const week = weekMinutes(column.assigneeId!)}
		{@const color = person?.avatarColor ?? '#a1a1aa'}
		<Tooltip.Root disabled={detail === 'full'}>
			<Tooltip.Trigger>
				{#snippet child({ props })}
					<div
						{...props}
						class="flex min-w-0 items-center gap-2.5 text-start {detail === 'avatar' ? 'justify-center' : ''}"
					>
						{#if detail === 'avatar'}
							<!-- Only the avatar: it is the link, with the load as its ring's fill. -->
							<a
								href={column.href}
								class="grid size-8 shrink-0 place-items-center rounded-full border-2 text-[11px] font-semibold"
								style:border-color={load.over ? 'var(--destructive)' : color}
								style:background-color="color-mix(in oklab, {color} 12%, var(--background))"
								aria-label="{column.label}, {column.sublabel}"
							>
								{personBadge(column.label).initials}
							</a>
						{:else}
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
									{#if detail === 'full' && horizontal}<span class="shrink-0 max-sm:hidden">
											{workspace.t('ui.ws.spitex.week_hours', { time: workHours(week) })}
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
						{/if}
					</div>
				{/snippet}
			</Tooltip.Trigger>
			<Tooltip.Content side="right" class="flex-col items-start gap-0.5">
				<p class="font-medium">{column.label}</p>
				<p class="tabular-nums">
					{workspace.t('ui.ws.spitex.day_hours', { time: workHours(minutes), target: workHours(dayTargetMinutes) })}
				</p>
				<p class="tabular-nums">{workspace.t('ui.ws.spitex.week_hours', { time: workHours(week) })}</p>
			</Tooltip.Content>
		</Tooltip.Root>
	{/if}
{/snippet}

<ModuleGate module="spitex" permission="spitex.read">
	<header class="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 *:[nav]:mb-0">
		<h1 class="text-xl font-semibold tracking-tight">{workspace.t('ui.ws.module.spitex')}</h1>
		<SpitexNav />
		<div class="ms-auto flex flex-wrap items-center gap-2">
			<WeekRelease {model} {people} />
			{#if canWrite}
				<Button size="sm" class="hidden md:inline-flex" onclick={() => createVisit()} aria-keyshortcuts="N">
					<Plus class="size-4" />{workspace.t('ui.ws.spitex.new_visit')}
				</Button>
			{/if}
		</div>
	</header>

	<!-- One line of tools: the period, the view, who is shown and «⋯» with printing, the week's load and the zoom. -->
	<CalendarToolbar
		period={model.period}
		{axis}
		compactDayTitle
		status={days}
		more="always"
		zoom={wide.current ? { value: zoom.of(axis.value), onstep: (direction) => grid?.stepZoom(direction) } : undefined}
	>
		{#snippet actions()}{@render staffMenu()}{/snippet}
		{#snippet menu()}
			<DropdownMenu.Item onclick={() => (reporting = true)}>
				<Printer class="size-4" />{workspace.t('ui.ws.spitex.print_plan')}
			</DropdownMenu.Item>
			<DropdownMenu.Item onclick={() => (weekLoad = true)}>
				<ChartColumn class="size-4" />{workspace.t('ui.ws.spitex.week_load_button')}
			</DropdownMenu.Item>
		{/snippet}
	</CalendarToolbar>

	<AsyncView resource={model.resource} skeleton="detail">
		<VisitBoard>
			{#snippet visits(toggleControl)}
				<Card.Root class="group/open h-fit">
					<Card.Header>
						<Card.Title>{workspace.t('ui.ws.spitex.open_visits')}</Card.Title>
						<Card.Action class="flex items-center">
							{#if canAddClient}
								<!-- Shown on hover and keyboard focus; always on touch screens, which cannot hover. -->
								<Button
									variant="ghost"
									size="icon-sm"
									class="opacity-0 transition-opacity group-focus-within/open:opacity-100 group-hover/open:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
									aria-label={workspace.t('ui.ws.spitex.new_client')}
									title={workspace.t('ui.ws.spitex.new_client')}
									onclick={() => clientSheet.show(null, {}, ['client'])}
								>
									<Plus class="size-4" />
								</Button>
							{/if}
							{@render toggleControl()}
						</Card.Action>
					</Card.Header>
					<Card.Content>
						<ul class="space-y-2">
							{#each model.open as visit (visit.id)}
								{@const name = openVisitName(visit)}
								<li
									class="group/visit bg-background relative rounded-lg border border-dashed p-2 text-sm {canWrite &&
									!visit.reserveState
										? 'ps-7'
										: ''} {dragging?.id === visit.id ? 'opacity-40' : ''}"
									onpointerenter={() => (pointedVisit = visit)}
									onpointerleave={() => (pointedVisit = null)}
								>
									{#if canWrite && !visit.reserveState}
										<!-- Pointer only; «Zuweisen» below is the keyboard and screen-reader way to do the same. -->
										<span
											draggable="true"
											aria-hidden="true"
											title={workspace.t('ui.ws.spitex.drag_visit', { title: name })}
											class="text-muted-foreground hover:bg-muted hover:text-foreground absolute inset-y-1 start-1 flex w-5 cursor-grab items-center justify-center rounded select-none active:cursor-grabbing"
											ondragstart={(event) => startDrag(event, visit)}
											ondragend={() => (dragging = null)}
										>
											<Grip class="size-4" />
										</span>
									{/if}
									{#if canEditClients && clientOf(visit)}
										{@const client = clientOf(visit)!}
										<Button
											size="icon-xs"
											variant="ghost"
											class="absolute end-1 top-1 opacity-0 transition-opacity group-focus-within/visit:opacity-100 group-hover/visit:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
											aria-label={workspace.t('ui.ws.spitex.edit_client', { name: client.name })}
											title={workspace.t('ui.ws.spitex.edit_client', { name: client.name })}
											onclick={() => clientSheet.show(client)}
										>
											<Pencil class="size-3.5" />
										</Button>
									{/if}
									<p class="pe-6 font-medium">{name}</p>
									<p class="text-muted-foreground text-xs">
										{workspace.t('ui.ws.spitex.window', { window: windowLabel(visit) })} · {visit.service
											? workspace.t(`ui.ws.spitex.service.${visit.service}`)
											: ''}
									</p>
									{#if canWrite && !visit.reserveState}
										<SearchPicker
											value=""
											size="sm"
											class="mt-2 w-auto"
											display={workspace.t('ui.ws.spitex.assign')}
											searchLabel={workspace.t('ui.ws.spitex.assign_to', { title: name })}
											options={candidates(visit).map(({ person, slot }) => ({
												value: person.id,
												label: person.name,
												detail: [
													person.jobTitle,
													slot ? workspace.i18n.time(slot) : workspace.t('ui.ws.spitex.no_slot'),
												]
													.filter(Boolean)
													.join(' · '),
											}))}
											onchange={(id) => assignTo(visit, id as UserId)}
										/>
									{/if}
									{#if canWrite && (visit.reserveState || visit.status !== 'done')}<Button
											variant="ghost"
											size="sm"
											class="mt-2 max-w-full"
											onclick={() => sheet.showReserve(visit)}
										>
											{workspace.t(visit.reserveState ? 'ui.ws.reserve.open' : 'ui.ws.reserve.title')}
										</Button>
									{:else if visit.reserveState}<span class="text-muted-foreground text-xs">
											{workspace.t('ui.ws.reserve.open')}
										</span>{/if}
								</li>
							{:else}
								<li class="text-muted-foreground flex items-center gap-2 text-sm">
									<CircleCheck class="size-4 text-emerald-600" />{workspace.t('ui.ws.spitex.none_open')}
								</li>
							{/each}
						</ul>
					</Card.Content>
				</Card.Root>
			{/snippet}
			{#snippet calendar()}
				{#if !wide.current}
					{#if canWrite && model.open.length > 0}<Button
							variant="outline"
							class="mb-3 min-h-11 w-full"
							disabled={model.assignableOpen.length === 0}
							onclick={() => model.autoAssign(shown)}
						>
							<Wand />{workspace.t('ui.ws.spitex.auto_assign')}
						</Button>{/if}
					<PlanList {model} people={shown} {handlers} {personHref} />
				{:else}
					<div id="spitex-plan">
						<Tooltip.Provider delayDuration={200}>
							<TimeGrid
								bind:this={grid}
								{columns}
								{handlers}
								axis={axis.value}
								bind:selectedId
								bind:dragging
								focus={pointedVisit}
								editable={canWrite}
								view={{
									zoom,
									corner,
									head: rowHead,
									labelWidth: layout.labelWidth,
									labelResize: {
										label: workspace.t('ui.ws.spitex.resize_staff'),
										min: labelLimits.min,
										max: labelLimits.max,
										onresize: (width) => layout.resizeLabel(width),
										oncommit: () => layout.save(),
									},
								}}
							/>
						</Tooltip.Provider>
					</div>
				{/if}
			{/snippet}
		</VisitBoard>
	</AsyncView>
	<WeekLoadSheet bind:open={weekLoad} {model} people={shown} />
	<AppointmentSheet
		bind:this={sheet}
		bind:selectedId
		contacts={model.resource.data?.clients ?? []}
		people={people.people}
		appointments={model.day}
	/>
	{#if canWrite}
		<FloatingAddButton label={workspace.t('ui.ws.spitex.new_visit')} onclick={() => createVisit()} />
	{/if}
</ModuleGate>
<ContactFormSheet bind:this={clientSheet} onSaved={(client, created) => created && planFirstVisit(client)} />

<ReportDialog bind:open={reporting} anchor={model.date} people={people.people} />
