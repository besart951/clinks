<!--
	One's own Spitex visits in the calendar's grid, by the day or the week, read-only: what care staff without the
	calendar see in the view «Kalender». A visit opens its day in the list, with the address, the route and what to
	record. A week the planning has not released yet says so, as in the list.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import CalendarClock from '@lucide/svelte/icons/calendar-clock';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import TimeGrid from '#lib/components/calendar/TimeGrid.svelte';
	import type { GridColumn, GridHandlers, TimeAxis } from '#lib/features/calendar/grid-types';
	import { GridSelection } from '#lib/features/calendar/time-grid.svelte';
	import { MyVisitsModel } from '#lib/features/spitex/my-visits.svelte';
	import { headingOf } from '#lib/features/calendar/appointment-heading';
	import type { CalendarPeriod } from '#lib/features/calendar/calendar-period.svelte';
	import type { TimeZoom } from '#lib/features/calendar/zoom.svelte';
	import type { Appointment } from '@clinks/domain/appointments';
	import type { CalendarDate } from '@clinks/domain/records';
	import { isoWeek, toCalendarDate, today } from '@clinks/domain/dates';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		period,
		zoom,
		axis,
		onopen,
	}: { period: CalendarPeriod; zoom: TimeZoom; axis: TimeAxis; onopen: (date: CalendarDate) => void } = $props();
	const workspace = useWorkspace();
	// The calendar's period, shared for the component's life.
	// svelte-ignore state_referenced_locally
	const model = new MyVisitsModel(workspace, period);
	let grid = $state<TimeGrid>();
	const selection = new GridSelection();
	onMount(() => model.resource.connect());

	const heading = (visit: Appointment) => headingOf(workspace, visit, model.client(visit)?.displayName);
	const handlers: GridHandlers = {
		label: (visit) => heading(visit).name,
		detail: (visit) => heading(visit).detail,
		open: (visit) => onopen(toCalendarDate(visit.start)),
		color: () => 'var(--primary)',
		assignee: () => null,
		// Read-only: nothing to create, move or stretch.
		create: () => {},
		drop: () => {},
		resize: () => {},
	};

	const columns = $derived(
		period.shownDays.map((day): GridColumn => ({
			key: day,
			label: workspace.i18n.format(day, { weekday: 'short', day: 'numeric' }),
			sublabel: period.unit === 'day' ? workspace.i18n.format(day, { month: 'long', year: 'numeric' }) : undefined,
			date: day,
			appointments: model.on(day),
			highlight: day === today(),
		})),
	);

	/** The calendar's zoom buttons step this grid. */
	export function stepZoom(direction: 1 | -1 | 0) {
		grid?.stepZoom(direction);
	}
</script>

<AsyncView resource={model.resource} skeleton="detail">
	{#if model.released}
		<TimeGrid bind:this={grid} {columns} {handlers} {selection} view={{ zoom, axis }} />
	{:else}
		<EmptyState
			icon={CalendarClock}
			title={workspace.t('ui.ws.visits.pending_title', { week: isoWeek(model.week) })}
			description={workspace.t('ui.ws.visits.pending_text')}
		/>
	{/if}
</AsyncView>
