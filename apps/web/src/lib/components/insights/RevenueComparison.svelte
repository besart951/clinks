<script lang="ts">
	import type { monthlyRevenue, PeriodRange } from '@clinks/domain/insights';
	import { addDays, fromCalendarDate } from '@clinks/domain/dates';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { comparison }: { comparison: ReturnType<typeof monthlyRevenue> } = $props();
	const workspace = useWorkspace();
	const format = $derived(
		new Intl.DateTimeFormat(workspace.i18n.locale, { day: 'numeric', month: 'long', year: 'numeric' }),
	);
	const rows = $derived([
		{ name: workspace.t('ui.ws.insights.previous_month'), ...comparison.previous },
		{ name: workspace.t('ui.ws.insights.prior_year_month'), ...comparison.priorYear },
	]);

	function period(range: PeriodRange) {
		return comparison.provisional
			? format.formatRange(fromCalendarDate(range.from), fromCalendarDate(addDays(range.to, -1)))
			: workspace.i18n.format(range.from, { month: 'long', year: 'numeric' });
	}

	function percentage(ratio: number) {
		const points = Math.round(Math.abs(ratio) * 10000);
		return (points === 0 ? '' : ratio < 0 ? '−' : '+') + workspace.i18n.percent(points);
	}
</script>

<dl aria-label={workspace.t('ui.ws.insights.comparison')} class="divide-y text-[13px] tabular-nums">
	{#each rows as row (row.range.from)}
		<div
			class="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1 py-2 first:pt-0 last:pb-0 wrap-anywhere"
		>
			<dt class="grid gap-0.5">
				<span class="font-medium">{row.name}</span>
				<span class="text-muted-foreground text-xs">{period(row.range)}</span>
			</dt>
			<dd class="grid gap-0.5 text-end">
				<span class="flex flex-wrap justify-end gap-x-2 font-semibold">
					<span>{row.difference > 0 ? '+ ' : ''}{workspace.i18n.money(row.difference)}</span>
					{#if row.ratio !== null}<span>{percentage(row.ratio)}</span>{/if}
				</span>
				<span class="text-muted-foreground text-xs">{workspace.i18n.money(row.amount)}</span>
			</dd>
			{#if row.ratio === null}
				<dd class="text-muted-foreground col-span-2 text-xs">
					{workspace.t(row.amount === 0 ? 'ui.ws.insights.zero_base' : 'ui.ws.insights.negative_base')}
				</dd>
			{/if}
		</div>
	{/each}
</dl>
