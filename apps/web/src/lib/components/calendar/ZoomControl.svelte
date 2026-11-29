<script lang="ts">
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import { maxZoom } from '#lib/features/calendar/zoom.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/**
	 * «− 100 % +» for a time grid's zoom, for a toolbar: the grid itself zooms (around what is in view), so the page
	 * passes its `stepZoom`. The percentage resets to the whole day.
	 */
	let { value, onstep }: { value: number; onstep: (direction: 1 | -1 | 0) => void } = $props();
	const workspace = useWorkspace();
	const percent = $derived(workspace.i18n.percent(Math.round(value * 100) * 100));
	const button =
		'text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring grid h-full place-items-center outline-none focus-visible:ring-2 focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-40';
</script>

<div
	class="flex h-8 items-stretch overflow-hidden rounded-md border pointer-coarse:h-11"
	role="group"
	aria-label={workspace.t('ui.ws.calendar.zoom')}
>
	<button
		type="button"
		class="{button} w-8 pointer-coarse:w-11"
		aria-label={workspace.t('ui.ws.calendar.zoom_out')}
		title={workspace.t('ui.ws.calendar.zoom_out')}
		disabled={value <= 1}
		onclick={() => onstep(-1)}
	>
		<Minus class="size-3.5" aria-hidden="true" />
	</button>
	<button
		type="button"
		class="{button} min-w-12 border-x px-1.5 text-xs tabular-nums"
		aria-label={workspace.t('ui.ws.calendar.zoom_reset', { zoom: percent })}
		title={workspace.t('ui.ws.calendar.zoom_reset', { zoom: percent })}
		disabled={value <= 1}
		onclick={() => onstep(0)}
	>
		{percent}
	</button>
	<button
		type="button"
		class="{button} w-8 pointer-coarse:w-11"
		aria-label={workspace.t('ui.ws.calendar.zoom_in')}
		title={workspace.t('ui.ws.calendar.zoom_in')}
		disabled={value >= maxZoom}
		onclick={() => onstep(1)}
	>
		<Plus class="size-3.5" aria-hidden="true" />
	</button>
</div>
