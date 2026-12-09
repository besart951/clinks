<!--
	The period a view shows (Tag · Woche · Monat): a second axis beside the views, so a segmented row of buttons
	rather than more tabs. Only the units the view offers; none when it offers one.
-->
<script lang="ts">
	import type { CalendarUnit } from '#lib/features/calendar/calendar-views';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		units,
		value,
		onchange,
	}: { units: readonly CalendarUnit[]; value: CalendarUnit; onchange: (unit: CalendarUnit) => void } = $props();
	const workspace = useWorkspace();
	const labels = {
		day: 'ui.ws.calendar.view_day',
		week: 'ui.ws.calendar.view_week',
		month: 'ui.ws.calendar.view_month',
	} satisfies Record<CalendarUnit, string>;
</script>

{#if units.length > 1}
	<div
		class="bg-muted inline-flex shrink-0 rounded-lg p-0.5"
		role="group"
		aria-label={workspace.t('ui.ws.calendar.unit_label')}
	>
		{#each units as unit (unit)}
			<button
				type="button"
				class="text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground min-h-8 rounded-md px-2.5 text-xs font-medium transition-colors aria-pressed:shadow-xs pointer-coarse:min-h-9 forced-colors:aria-pressed:outline-2"
				aria-pressed={value === unit}
				onclick={() => onchange(unit)}
			>
				{workspace.t(labels[unit])}
			</button>
		{/each}
	</div>
{/if}
