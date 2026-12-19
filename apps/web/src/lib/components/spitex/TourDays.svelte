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
	class="bg-muted relative flex w-full min-w-0 gap-0.5 rounded-lg p-0.5 md:w-auto md:max-w-xl md:flex-[1_1_16rem]"
	role="group"
	aria-label={workspace.t('ui.ws.calendar.view_week')}
>
	{#each model.week as day (day)}
		{@const open = model.openOn(day)}
		{@const active = day === model.date}
		<button
			type="button"
			class="@container/tour-day flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-md py-1 text-xs md:w-20 md:min-h-8 md:flex-auto md:pointer-coarse:min-h-11 {active
				? 'bg-background text-foreground font-semibold shadow-xs'
				: 'text-muted-foreground hover:text-foreground'}"
			onclick={() => model.setDate(day)}
			aria-pressed={active}
		>
			<!-- The week can be narrower next to the desktop sidebar than on a phone in landscape. -->
			<span class="flex flex-col items-center gap-0.5 @min-[5rem]/tour-day:flex-row @min-[5rem]/tour-day:gap-1">
				<span class="w-min tabular-nums @min-[3.25rem]/tour-day:w-auto">
					{tourDayName(workspace.i18n, day)}
				</span>
				{#if open > 0}<Count
						value={open}
						tone="warning"
						label={workspace.t('ui.ws.spitex.open_count', { count: open })}
					/>{:else}<Check class="text-success my-0.5 size-3.5" aria-hidden="true" /><span class="sr-only">
						{workspace.t('ui.ws.spitex.all_assigned')}
					</span>{/if}
			</span>
		</button>
	{/each}
</div>
