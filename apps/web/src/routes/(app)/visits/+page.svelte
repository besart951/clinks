<script lang="ts">
	import { visitCount } from '#lib/features/spitex/load';
	import { onMount } from 'svelte';
	import CalendarClock from '@lucide/svelte/icons/calendar-clock';
	import CalendarX from '@lucide/svelte/icons/calendar-x-2';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import ModuleGate from '#lib/components/shell/ModuleGate.svelte';
	import CalendarToolbar from '#lib/components/calendar/CalendarToolbar.svelte';
	import { MyVisitsModel } from '#lib/features/spitex/my-visits.svelte';
	import ReportDialog from '#lib/components/spitex/ReportDialog.svelte';
	import Printer from '@lucide/svelte/icons/printer';
	import VisitSheet, { type VisitSheetTarget } from '#lib/components/care/VisitSheet.svelte';
	import type { Appointment } from '@clinks/domain/types';
	import { Button } from '@clinks/ui/components/ui/button';
	import { partyVisitLabel } from '@clinks/domain/party';
	import { isoWeek, today } from '@clinks/domain/dates';
	import { MediaQuery } from 'svelte/reactivity';
	import VisitCard from '#lib/components/spitex/VisitCard.svelte';
	import { page } from '$app/state';
	import { routeQuery } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	// A notification links to its week.
	const linked = routeQuery(page.url).get('week');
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
	const model = new MyVisitsModel(workspace, linked && /^\d{4}-\d{2}-\d{2}$/.test(linked) ? linked : undefined);
	const week = $derived(isoWeek(model.week));
	const wide = new MediaQuery('min-width: 48rem');
	onMount(() => model.resource.connect());
</script>

<svelte:head><title>{workspace.t('ui.ws.visits.title')} · CLinks</title></svelte:head>

<ModuleGate module="spitex" permission="spitex.own.read">
	<!-- On a phone the visits come first: no description. -->
	<PageHeader
		title={workspace.t('ui.ws.visits.title')}
		description={wide.current ? workspace.t('ui.ws.visits.text') : undefined}
	>
		{#snippet actions()}
			<Button variant="outline" onclick={() => (reporting = true)}>
				<Printer class="size-4" /><span class="max-sm:sr-only">{workspace.t('ui.ws.spitex.print_plan')}</span>
			</Button>
		{/snippet}
	</PageHeader>

	<CalendarToolbar period={model.period} />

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
</ModuleGate>

<ReportDialog bind:open={reporting} anchor={model.period.anchor} own />
<VisitSheet bind:open={recordOpen} target={recording} />
