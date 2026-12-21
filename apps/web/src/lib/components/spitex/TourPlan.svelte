<!--
	The Spitex day as a tour plan: the open visits beside the staff in rows, the week's release, automatic
	assignment, printing and the week's load. The calendar's view «Team» in a Spitex workspace. On a phone a list per
	person instead of the grid.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import Wand from '@lucide/svelte/icons/wand-sparkles';
	import Printer from '@lucide/svelte/icons/printer';
	import ChartColumn from '@lucide/svelte/icons/chart-column';
	import * as Card from '@clinks/ui/components/ui/card';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import VisitBoard from '#lib/components/spitex/VisitBoard.svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import WeekRelease from '#lib/components/spitex/WeekRelease.svelte';
	import WeekLoadSheet from '#lib/components/spitex/WeekLoadSheet.svelte';
	import TimeGrid from '#lib/components/calendar/TimeGrid.svelte';
	import TourDays from './TourDays.svelte';
	import ClientPicker from './ClientPicker.svelte';
	import type { Appointment } from '@clinks/domain/appointments';
	import VisitSuggestionDialog from './VisitSuggestionDialog.svelte';
	import { TourActions } from '#lib/features/spitex/tour-actions.svelte';
	import TourDialogs from './TourDialogs.svelte';
	import OpenVisit from './OpenVisit.svelte';
	import StaffRowHead from './StaffRowHead.svelte';
	import StaffMenu from './StaffMenu.svelte';
	import { tourDayName } from '#lib/features/spitex/tour-days';
	import { GridSelection } from '#lib/features/calendar/time-grid.svelte';
	import type { GridColumn, GridHandlers } from '#lib/features/calendar/grid-types';
	import CalendarToolbar from '#lib/components/calendar/CalendarToolbar.svelte';
	import PlanList from '#lib/components/spitex/PlanList.svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { AxisSetting } from '#lib/features/calendar/axis.svelte';
	import { TimeZoom } from '#lib/features/calendar/zoom.svelte';
	import AppointmentSheet from '#lib/components/calendar/AppointmentSheet.svelte';
	import { canSetRole } from '#lib/features/contacts/contact-roles';
	import ContactFormSheet from '#lib/components/contacts/ContactFormSheet.svelte';
	import type { AppointmentFields } from '#lib/features/calendar/appointment-form.svelte';
	import type { Party } from '@clinks/domain/party';
	import { PlanningModel } from '#lib/features/spitex/planning.svelte';
	import { headingOf } from '#lib/features/calendar/appointment-heading';
	import { tourTotal, workHours, visitCount } from '#lib/features/spitex/load';
	import { PlanLayout, labelLimits, openRowLimits } from '#lib/features/spitex/plan-layout.svelte';
	import ResizeHandle from '@clinks/ui/kit/ResizeHandle.svelte';
	import * as Tooltip from '@clinks/ui/components/ui/tooltip';
	import { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import ReportDialog from '#lib/components/spitex/ReportDialog.svelte';
	import { today } from '@clinks/domain/dates';
	import type { CalendarDate } from '@clinks/domain/records';
	import type { UserId } from '@clinks/domain/ids';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		anchor,
		ondate,
	}: {
		/** The day to start on. */
		anchor?: CalendarDate;
		/** Each day the plan moves to, for the calendar around it. */
		ondate?: (date: CalendarDate) => void;
	} = $props();
	const workspace = useWorkspace();
	// The start only: from then on the plan keeps its own day and reports it.
	// svelte-ignore state_referenced_locally
	const model = new PlanningModel(workspace, anchor, ondate);
	/** People in rows and time running right reads like a tour plan; the columns view stays a choice. */
	const axis = new AxisSetting(page, 'horizontal');
	const zoom = new TimeZoom(workspace.platform.preferences);
	const layout = new PlanLayout(workspace.platform.preferences);
	const people = new PeopleDirectory(workspace);
	let reporting = $state(false);
	let weekLoad = $state(false);
	let weekSheet: WeekLoadSheet;
	let suggestion = $state.raw<Appointment | null>(null);
	function closeSuggestions(next?: 'capacity' | 'reserve') {
		const target = suggestion;
		suggestion = null;
		if (next === 'capacity') weekSheet.showCapacity();
		if (next === 'reserve' && target) sheet.showReserve(target);
	}
	const canWrite = $derived(workspace.session.can('spitex.write') && workspace.session.can('calendar.write'));
	const canAddClient = $derived(canWrite && workspace.session.can('contacts.write') && canSetRole(workspace, 'client'));
	let clientSheet: ContactFormSheet;
	let grid = $state<TimeGrid>();
	const staff = $derived(people.people);
	/** Staff shown as rows; the menu «Mitarbeitende» hides the others. */
	const shown = $derived(staff.filter((person) => !model.hiddenPeople.includes(person.id)));
	const horizontal = $derived(axis.value === 'horizontal');
	/** A phone lists each person's visits instead of squeezing them into a time grid. */
	const wide = new MediaQuery('min-width: 48rem');

	function personHref(id: UserId) {
		return href(`/team/${id}?from=${encodeURIComponent('/calendar?view=team')}`);
	}
	let sheet: AppointmentSheet;
	/** The marked visit, the one dragged from the list or inside the plan, and the open one pointed at in the list. */
	const selection = new GridSelection();
	const actions = new TourActions(workspace, model, selection);

	onMount(() => model.resource.connect());

	/** A new visit on the day on show, still open; the calendar's «Neu» and the N key call it in this view. */
	export function createVisit(preset: Partial<AppointmentFields> = {}) {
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
	function planFirstVisit(client: Pick<Party, 'id'>) {
		createVisit({ partyId: client.id });
	}

	const handlers: GridHandlers = {
		label: (visit) =>
			visit.assigneeId === null
				? model.clientOf(visit)?.name || workspace.t('ui.ws.spitex.no_linked_client')
				: headingOf(workspace, visit, model.clientOf(visit)?.name).name,
		detail: (visit) => headingOf(workspace, visit, model.clientOf(visit)?.name).detail,
		open: (appointment) => sheet.show(appointment),
		create: () => canWrite && createVisit(),
		arrival: actions.window,
		preview: actions.preview,
		drop: (appointment, _date, minutes, assigneeId, preview) => {
			if (!appointment.reserveState && !appointment.assigneeId && assigneeId) return actions.drop(preview);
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
			appointments: model.open.filter((v) => !v.durationOnly),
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

	// The first column already contains all open visits, even when the side list is collapsed.
	const total = $derived(tourTotal(columns.flatMap((column) => column.appointments)));

	/** «4:45 h geplant»: read out with each row, so the day's load is heard where the visits are. */
	function dayLoadText(userId: UserId) {
		const minutes = model.minutesFor(userId, model.date);
		return minutes
			? workspace.t('ui.ws.spitex.day_load', { time: workHours(minutes) })
			: workspace.t('ui.ws.spitex.day_free');
	}
</script>

{#snippet days()}<TourDays {model} />{/snippet}

<!-- The day on show and its planned hours, above the row labels; just the hours when the column is narrow. -->
{#snippet corner(width: number)}
	<div class="text-muted-foreground flex w-full items-baseline justify-between gap-2 text-[11px] font-semibold">
		{#if PlanLayout.detail(width) === 'full'}
			<span class="truncate uppercase max-sm:hidden">
				{workspace.i18n.format(model.date, { weekday: 'long', day: 'numeric', month: 'short' })}
			</span>
			<span class="uppercase sm:hidden">{tourDayName(workspace.i18n, model.date)}</span>
		{:else if PlanLayout.detail(width) === 'short'}
			<span class="uppercase">{tourDayName(workspace.i18n, model.date)}</span>
		{/if}
		<span class="shrink-0 tabular-nums" title={workspace.t('ui.ws.spitex.day_total')}>
			{workHours(total.minutes)} h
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
					class="tint-warning text-warning rounded px-1.5 tabular-nums"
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
		<StaffRowHead {column} {model} person={people.get(column.assigneeId)} {detail} />
	{/if}
{/snippet}

<div class="contents">
	<!-- Keep the staff filter beside the release on phones so even «Today» leaves room for the date. -->
	<div class="mb-3 flex flex-wrap items-center gap-2 empty:hidden">
		<WeekRelease {model} {people} />
		{#if !wide.current}<div class="ms-auto"><StaffMenu {model} {staff} {shown} /></div>{/if}
	</div>

	<!-- One line of tools: the period, the view, who is shown and «⋯» with printing, the week's load and the zoom. -->
	<CalendarToolbar
		period={model.period}
		options={{
			axis,
			compactDayTitle: true,
			status: days,
			more: 'always',
			zoom: wide.current ? { value: zoom.of(axis.value), onstep: (direction) => grid?.stepZoom(direction) } : undefined,
		}}
	>
		{#snippet actions()}{#if wide.current}<StaffMenu {model} {staff} {shown} />{/if}{/snippet}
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
		<p role="status" aria-label={workspace.t('ui.ws.spitex.day_total')} class="mb-2 text-sm tabular-nums">
			<strong class="font-semibold">{visitCount(workspace, total.count)}</strong>
			<span class="text-muted-foreground">
				· {workspace.t('ui.ws.spitex.day_load', { time: workHours(total.minutes) })}
				· {workspace.t('ui.ws.spitex.day_open', { count: total.open })}
			</span>
		</p>
		<VisitBoard count={model.open.length}>
			{#snippet visits(toggleControl)}
				<Card.Root size="sm" class="group/open h-fit">
					<Card.Header>
						<Card.Title class="flex flex-wrap items-center gap-1.5">
							<span>{workspace.t('ui.ws.spitex.open_visits')}</span>
							<span data-open-count class="bg-muted text-muted-foreground rounded-md px-1.5 text-xs tabular-nums">
								{model.open.length}
							</span>
						</Card.Title>
						<Card.Action class="flex items-center">
							{#if canWrite}
								<ClientPicker
									clients={model.resource.data?.clients ?? []}
									onpick={planFirstVisit}
									oncreate={canAddClient ? () => clientSheet.show(null, {}, 'client') : undefined}
								/>
							{/if}
							{@render toggleControl()}
						</Card.Action>
					</Card.Header>
					<Card.Content>
						<ul class="space-y-2">
							{#each model.groups as [key, visits] (key)}
								<OpenVisit
									{visits}
									{model}
									showGrid={wide.current}
									tools={{
										actions,
										editClient: (client) => clientSheet.show(client),
										reserve: (open) => sheet.showReserve(open),
										suggest: (open) => (suggestion = open),
									}}
								/>
							{:else}
								<li class="text-muted-foreground flex items-center gap-2 text-sm">
									<CircleCheck class="text-success size-4" />{workspace.t('ui.ws.spitex.none_open')}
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
							class="mb-2 min-h-11 w-full"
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
								{selection}
								view={{
									axis: axis.value,
									fullDay: true,
									editable: canWrite,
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
	{#if suggestion}
		<VisitSuggestionDialog visit={suggestion} {people} {model} close={closeSuggestions} />
	{/if}
	<WeekLoadSheet bind:this={weekSheet} bind:open={weekLoad} {model} people={shown} />
	<AppointmentSheet
		bind:this={sheet}
		bind:selectedId={selection.selectedId}
		contacts={model.resource.data?.clients ?? []}
		people={people.people}
		appointments={model.day}
	/>
</div>
<ContactFormSheet bind:this={clientSheet} onSaved={(client, created) => created && planFirstVisit(client)} />

<TourDialogs {actions} {staff} />
<ReportDialog bind:open={reporting} period={model.period} audience={{ staff, hidden: model.hiddenPeople }} />
