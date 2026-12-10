<!--
	The tour plan's week: one segment per day, the open visits counted on it or a tick when everything is assigned.
	Beside the period on a wide screen, across the width on a phone.
-->
<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import Count from '@clinks/ui/kit/Count.svelte';
	import type { PlanningModel } from '#lib/features/spitex/planning.svelte';
	import { tourDayName } from '#lib/features/spitex/tour-days';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { model }: { model: PlanningModel } = $props();
	const workspace = useWorkspace();
</script>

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
			<span>{tourDayName(workspace.i18n, day)}</span>
			{#if open > 0}<Count
					value={open}
					tone="warning"
					label={workspace.t('ui.ws.spitex.open_count', { count: open })}
				/>{:else}<Check class="text-success size-3.5" aria-hidden="true" /><span class="sr-only">
					{workspace.t('ui.ws.spitex.all_assigned')}
				</span>{/if}
		</button>
	{/each}
</div>
