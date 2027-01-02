<script lang="ts">
	import MapPin from '@lucide/svelte/icons/map-pin';
	import type { WorkBlock } from '@clinks/domain/work-time';
	import { mapsUrl } from '#lib/maps';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Compact external map links for one-shot clock-in and clock-out coordinates. */
	let {
		block,
	}: { block: Pick<WorkBlock, 'startLat' | 'startLng' | 'startAccuracyM' | 'endLat' | 'endLng' | 'endAccuracyM'> } =
		$props();
	const workspace = useWorkspace();

	const points = $derived(
		[
			block.startLat != null && block.startLng != null
				? {
						key: 'start',
						lat: block.startLat,
						lng: block.startLng,
						accuracyM: block.startAccuracyM ?? null,
						short: workspace.t('ui.ws.time.stamp_start_short'),
						title: workspace.t('ui.ws.time.stamp_start_location'),
					}
				: null,
			block.endLat != null && block.endLng != null
				? {
						key: 'end',
						lat: block.endLat,
						lng: block.endLng,
						accuracyM: block.endAccuracyM ?? null,
						short: workspace.t('ui.ws.time.stamp_end_short'),
						title: workspace.t('ui.ws.time.stamp_end_location'),
					}
				: null,
		].filter((point) => point !== null),
	);
</script>

{#if points.length}
	<span class="inline-flex flex-wrap items-center gap-1">
		{#each points as point (point.key)}
			{@const accuracy =
				point.accuracyM != null ? workspace.t('ui.ws.time.stamp_accuracy', { meters: point.accuracyM }) : ''}
			{@const visible = accuracy ? `${point.short} ${accuracy}` : point.short}
			<a
				href={mapsUrl(`${point.lat.toFixed(6)},${point.lng.toFixed(6)}`)}
				target="_blank"
				rel="noopener noreferrer"
				class="text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:ring-ring inline-flex min-h-6 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap tabular-nums focus-visible:ring-2 focus-visible:outline-none"
				aria-label="{visible} — {point.title}"
				title="{point.title}{accuracy ? ` (${accuracy})` : ''}"
				onclick={(event) => event.stopPropagation()}
			>
				<MapPin class="size-3 shrink-0" aria-hidden="true" />
				{visible}
			</a>
		{/each}
	</span>
{/if}
