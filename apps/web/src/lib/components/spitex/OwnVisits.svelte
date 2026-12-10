<!--
	One's own Spitex visits as released by the planning, day by day: time, client, the address that opens the route
	and what to record. The calendar's list with «Nur meine» in a Spitex workspace (formerly «Meine Einsätze»). A
	week the planning has not released yet says so instead of showing a plan that may still change.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import CalendarClock from '@lucide/svelte/icons/calendar-clock';
	import CalendarX from '@lucide/svelte/icons/calendar-x-2';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import ReportDialog from '#lib/components/spitex/ReportDialog.svelte';
	import VisitCard from '#lib/components/spitex/VisitCard.svelte';
	import VisitSheet, { type VisitSheetTarget } from '#lib/components/care/VisitSheet.svelte';
	import { MyVisitsModel } from '#lib/features/spitex/my-visits.svelte';
	import { visitCount } from '#lib/features/spitex/load';
	import type { CalendarPeriod } from '#lib/features/calendar/calendar-period.svelte';
	import type { Appointment } from '@clinks/domain/appointments';
	import { partyVisitLabel } from '@clinks/domain/party';
	import { isoWeek, today } from '@clinks/domain/dates';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { period }: { period: CalendarPeriod } = $props();
	const workspace = useWorkspace();
	// The calendar's period, shared for the component's life.
	// svelte-ignore state_referenced_locally
	const model = new MyVisitsModel(workspace, period);
	const week = $derived(isoWeek(model.week));
	let reporting = $state(false);
	let recording = $state<VisitSheetTarget | null>(null);
	let recordOpen = $state(false);
	// Services are recorded once the visit has begun.
	const recordable = (visit: Appointment) =>
		visit.status !== 'cancelled' && !!visit.partyId && Date.parse(visit.start) <= Date.now();
	function record(visit: Appointment, client: string, view: VisitSheetTarget['view']) {
		recording = { visit, client, view };
		recordOpen = true;
	}
	onMount(() => model.resource.connect());

	/** The own plan for printing, from the calendar's «⋯». */
	export function print() {
		reporting = true;
	}
</script>

<AsyncView resource={model.resource} skeleton="detail">
	{#if !model.released}
		<EmptyState
			icon={CalendarClock}
			title={workspace.t('ui.ws.visits.pending_title', { week })}
			description={workspace.t('ui.ws.visits.pending_text')}
		/>
	{:else if model.days.length === 0}
		<EmptyState icon={CalendarX} title={workspace.t('ui.ws.visits.none_title')} />
	{:else}
		<div class="@container space-y-6">
			{#each model.days as day (day.date)}
				<section aria-labelledby="day-{day.date}">
					<h3
						id="day-{day.date}"
						class="mb-2 flex items-baseline gap-2 text-sm font-semibold capitalize {day.date === today()
							? 'text-primary'
							: ''}"
					>
						{workspace.i18n.format(day.date, { weekday: 'long', day: 'numeric', month: 'long' })}
						{#if day.date === today()}<span class="text-xs font-medium normal-case">
								{workspace.t('ui.ws.calendar.today')}
							</span>{/if}
						<span class="text-muted-foreground ms-auto text-xs font-normal normal-case">
							{visitCount(workspace, day.visits.length)}
						</span>
					</h3>
					<!-- The width of a desktop holds two visits side by side. -->
					<ul class="grid gap-2 @3xl:grid-cols-2">
						{#each day.visits as visit (visit.id)}
							<VisitCard
								{visit}
								{model}
								onrecord={recordable(visit)
									? (view) => record(visit, partyVisitLabel(visit, model.client(visit)?.displayName), view)
									: null}
							/>
						{/each}
					</ul>
				</section>
			{/each}
		</div>
	{/if}
</AsyncView>

<ReportDialog bind:open={reporting} anchor={period.anchor} own />
<VisitSheet bind:open={recordOpen} target={recording} />
