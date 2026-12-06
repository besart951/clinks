<script lang="ts">
	import type { VitalRange, VitalSign } from '@clinks/domain/care-record';
	import { useWorkspace } from '#lib/workspace.svelte';

	/**
	 * Blood pressure over the last readings: systolic and diastolic as two thin lines with a legend, the client's
	 * upper systolic limit as a reference line, a tooltip on each point. The table beside it is the alternative.
	 */
	let { chart }: { chart: { readings: VitalSign[]; limit: VitalRange | undefined; label: string } } = $props();
	const workspace = useWorkspace();
	const width = 360,
		height = 180,
		left = 32,
		right = 12,
		top = 12,
		bottom = 24;
	const values = $derived(chart.readings.flatMap((r) => [r.systolic!, r.diastolic!]));
	const low = $derived(Math.floor((Math.min(...values, chart.limit?.max ?? 200) - 10) / 20) * 20);
	const high = $derived(Math.ceil((Math.max(...values, chart.limit?.max ?? 0) + 10) / 20) * 20);
	const ticks = $derived(Array.from({ length: (high - low) / 20 + 1 }, (_, index) => low + index * 20));
	const x = (index: number) =>
		left + (chart.readings.length < 2 ? 0 : (index * (width - left - right)) / (chart.readings.length - 1));
	const y = (value: number) => top + ((high - value) * (height - top - bottom)) / (high - low);
	const line = (key: 'systolic' | 'diastolic') =>
		chart.readings.map((reading, index) => `${index ? 'L' : 'M'}${x(index)},${y(reading[key]!)}`).join(' ');
	const day = (reading: VitalSign) =>
		workspace.i18n.format(reading.measuredAt.slice(0, 10), { day: 'numeric', month: 'numeric' });
</script>

<figure class="pressure grid gap-2">
	<div class="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-hidden="true">
		<span class="flex items-center gap-1.5">
			<span class="key key-1"></span>{workspace.t('ui.ws.record.vital_systolic')}
		</span>
		<span class="flex items-center gap-1.5">
			<span class="key key-2"></span>{workspace.t('ui.ws.record.vital_diastolic')}
		</span>
		{#if chart.limit?.max}
			<span class="flex items-center gap-1.5">
				<span class="key key-limit"></span>{workspace.t('ui.ws.record.limit_line', { value: chart.limit.max })}
			</span>
		{/if}
	</div>
	<svg viewBox="0 0 {width} {height}" class="h-auto w-full" role="img" aria-label={chart.label}>
		{#each ticks as tick (tick)}
			<line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} class="grid-line" />
			<text x={left - 6} y={y(tick)} class="tick" text-anchor="end" dominant-baseline="middle">{tick}</text>
		{/each}
		{#if chart.limit?.max}
			<line x1={left} x2={width - right} y1={y(chart.limit.max)} y2={y(chart.limit.max)} class="limit" />
		{/if}
		<path d={line('systolic')} class="series series-1" />
		<path d={line('diastolic')} class="series series-2" />
		{#each chart.readings as reading, index (reading.id)}
			<g>
				<title>{day(reading)} · {reading.systolic}/{reading.diastolic} mmHg</title>
				<circle cx={x(index)} cy={y(reading.systolic!)} r="4" class="dot series-1" />
				<circle cx={x(index)} cy={y(reading.diastolic!)} r="4" class="dot series-2" />
				<circle cx={x(index)} cy={(y(reading.systolic!) + y(reading.diastolic!)) / 2} r="14" class="hit" />
			</g>
			{#if index === 0 || index === chart.readings.length - 1 || chart.readings.length <= 6}
				<text x={x(index)} y={height - 6} class="tick" text-anchor="middle">{day(reading)}</text>
			{/if}
		{/each}
	</svg>
</figure>

<style>
	.pressure {
		--series-1: #257de0;
		--series-2: #f47230;
		--limit: #dc3c3d;
	}
	:global(.dark) .pressure {
		--series-1: #338ced;
		--series-2: #e76624;
		--limit: #eb6263;
	}
	.key {
		display: inline-block;
		width: 14px;
		height: 2px;
		border-radius: 1px;
	}
	.key-1 {
		background: var(--series-1);
	}
	.key-2 {
		background: var(--series-2);
	}
	.key-limit {
		background: var(--limit);
	}
	.grid-line {
		stroke: var(--border);
		stroke-width: 1;
	}
	.limit {
		stroke: var(--limit);
		stroke-width: 1;
	}
	.tick {
		fill: var(--muted-foreground);
		font-size: 11px;
	}
	.series {
		fill: none;
		stroke-width: 2;
		stroke-linejoin: round;
		stroke-linecap: round;
	}
	.series-1 {
		stroke: var(--series-1);
	}
	.series-2 {
		stroke: var(--series-2);
	}
	.dot {
		stroke: var(--card);
		stroke-width: 2;
	}
	.dot.series-1 {
		fill: var(--series-1);
	}
	.dot.series-2 {
		fill: var(--series-2);
	}
	.hit {
		fill: transparent;
	}
</style>
