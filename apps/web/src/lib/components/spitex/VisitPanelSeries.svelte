<!-- The panel's «Serie»: loads the visits of the series, or leads to the plan where a series starts. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import type { Appointment } from '@clinks/domain/appointments';
	import { Button } from '@clinks/ui/components/ui/button';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import type { TourActions } from '#lib/features/spitex/tour-actions.svelte';
	import { Resource } from '#lib/state/resource.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import VisitSeries from './VisitSeries.svelte';

	let {
		actions,
		visit,
		staff,
		close,
	}: { actions: TourActions; visit: Appointment; staff: Person[]; close: () => void } = $props();
	const workspace = useWorkspace();
	const repeatable = $derived(!!visit.seriesId && !visit.durationOnly);
	const resource = new Resource(workspace.changes, ['visitNeeds', 'appointments'], async () => {
		const { seriesId } = visit;
		if (!seriesId) return { need: undefined, rows: [] };
		const [needs, rows] = await Promise.all([
			workspace.api.visitNeeds.list((need) => need.id === seriesId && !need.retired),
			workspace.api.appointments.list((row) => row.kind === 'spitex' && row.seriesId === seriesId),
		]);
		return { need: needs[0], rows };
	});
	onMount(() => {
		if (visit.partyId) workspace.recordAccess.opened(visit.partyId, 'client');
		return resource.connect();
	});
	function plan() {
		if (visit.durationOnly) actions.editing = [visit];
		else actions.week = { visit, repeat: false };
		close();
	}
</script>

{#snippet missing()}
	<div class="grid justify-items-start gap-2">
		<p class="text-muted-foreground">
			{workspace.t(visit.durationOnly ? 'ui.ws.plan_panel.series_flex' : 'ui.ws.plan_panel.series_none')}
		</p>
		{#if actions.model.clientOf(visit)}
			<Button variant="outline" class="pointer-coarse:min-h-11" onclick={plan}>
				{workspace.t(visit.durationOnly ? 'ui.ws.tour.plan' : 'ui.ws.weekplan.title')}
			</Button>
		{/if}
	</div>
{/snippet}

{#if repeatable}
	<AsyncView {resource}>
		{#snippet children(data)}
			{#if data.need}
				<VisitSeries source={{ visit, need: data.need, rows: data.rows }} {staff} {close} />
			{:else}{@render missing()}{/if}
		{/snippet}
	</AsyncView>
{:else}{@render missing()}{/if}
