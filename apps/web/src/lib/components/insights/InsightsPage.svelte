<script lang="ts">
	import { onMount } from 'svelte';
	import ChartColumn from '@lucide/svelte/icons/chart-column';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Download from '@lucide/svelte/icons/download';
	import { insightPeriods } from '@clinks/domain/insights';
	import { Button } from '@clinks/ui/components/ui/button';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import ToggleChoice from '#lib/components/common/ToggleChoice.svelte';
	import InsightsTables from './InsightsTables.svelte';
	import { Insights, periodLabels, receivableLabels } from '#lib/features/insights/insights.svelte';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Auswertungen: the management's overview of a week, month, quarter or year. */
	const workspace = useWorkspace();
	const model = new Insights(workspace);
	onMount(() => model.resource.connect());

	const revenue = $derived(model.revenue);
	const series = $derived(model.series);
	const peak = $derived(Math.max(1, ...series.map((p) => p.amount)));
	const receivables = $derived(model.receivables);
	const owed = $derived(receivables.reduce((sum, b) => sum + b.amount, 0));
	const unbilled = $derived(model.unbilled);
	const team = $derived(model.utilization);
	const average = $derived.by(() => {
		const known = team.filter((row) => row.worked > 0);
		const care = known.reduce((sum, row) => sum + row.care, 0);
		const worked = known.reduce((sum, row) => sum + row.worked, 0);
		return worked ? care / worked : null;
	});
	const ageTone = ['bg-foreground', 'bg-muted-foreground', 'bg-amber-600'];
	const percent = (value: number) => workspace.i18n.percent(Math.round(value * 100) * 100);
</script>

<div class="mx-auto grid w-full max-w-6xl grid-cols-[minmax(0,1fr)] gap-6">
	<header class="flex flex-wrap items-center gap-3">
		<h1 class="text-3xl font-semibold">{workspace.t('ui.ws.insights.title')}</h1>
		<div class="ms-auto flex flex-wrap items-center gap-2">
			<ToggleChoice
				choice={{
					id: 'insights-period',
					label: workspace.t('ui.ws.insights.period'),
					look: 'segmented',
					quiet: true,
					options: insightPeriods.map((kind) => ({ value: kind, label: workspace.t(periodLabels[kind]) })),
				}}
				value={model.kind}
				onchange={(value) => (model.kind = insightPeriods.find((kind) => kind === value) ?? 'month')}
			/>
			<div class="flex items-center gap-1">
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={workspace.t('ui.ws.insights.prev')}
					onclick={() => model.shift(-1)}
				>
					<ChevronLeft />
				</Button>
				<p class="min-w-32 text-center text-sm font-medium" aria-live="polite">{model.label()}</p>
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={workspace.t('ui.ws.insights.next')}
					onclick={() => model.shift(1)}
				>
					<ChevronRight />
				</Button>
			</div>
			<Button variant="outline" onclick={() => model.download()}>
				<Download />{workspace.t('ui.ws.insights.export')}
			</Button>
		</div>
	</header>

	<AsyncView resource={model.resource}>
		{#snippet children({ invoices })}
			{#if invoices.length === 0}
				<EmptyState
					icon={ChartColumn}
					title={workspace.t('ui.ws.insights.empty')}
					description={workspace.t('ui.ws.insights.empty_text')}
				/>
			{:else}
				<dl class="grid grid-cols-2 gap-x-6 gap-y-5 border-b pb-6 md:grid-cols-4">
					<div>
						<dt class="text-muted-foreground text-xs font-medium tracking-wider uppercase">
							{workspace.t('ui.ws.insights.kpi_revenue')}
						</dt>
						<dd class="mt-1 text-2xl font-semibold tabular-nums">{workspace.i18n.money(revenue.current)}</dd>
						{#if revenue.change !== null}<dd
								class="text-xs {revenue.change < 0
									? 'text-amber-700 dark:text-amber-400'
									: 'text-emerald-700 dark:text-emerald-400'}"
							>
								{workspace.t('ui.ws.insights.kpi_change', {
									change: (revenue.change > 0 ? '+' : '') + percent(revenue.change),
								})}
							</dd>{/if}
					</div>
					<div>
						<dt class="text-muted-foreground text-xs font-medium tracking-wider uppercase">
							{workspace.t('ui.ws.insights.kpi_owed')}
						</dt>
						<dd class="mt-1 text-2xl font-semibold tabular-nums">{workspace.i18n.money(owed)}</dd>
						<dd class="text-muted-foreground text-xs">
							{workspace.t('ui.ws.insights.kpi_owed_hint', {
								count: receivables.reduce((sum, b) => sum + b.count, 0),
								late: receivables[2].count,
							})}
						</dd>
					</div>
					{#if model.showsTeam}
						<div>
							<dt class="text-muted-foreground text-xs font-medium tracking-wider uppercase">
								{workspace.t('ui.ws.insights.kpi_utilization')}
							</dt>
							<dd class="mt-1 text-2xl font-semibold tabular-nums">{average === null ? '–' : percent(average)}</dd>
							<dd class="text-muted-foreground text-xs">{workspace.t('ui.ws.insights.kpi_utilization_hint')}</dd>
						</div>
					{:else}
						<div>
							<dt class="text-muted-foreground text-xs font-medium tracking-wider uppercase">
								{workspace.t('ui.ws.insights.kpi_overdue')}
							</dt>
							<dd class="mt-1 text-2xl font-semibold tabular-nums">{model.overdue.length}</dd>
						</div>
					{/if}
					<div>
						<dt class="text-muted-foreground text-xs font-medium tracking-wider uppercase">
							{workspace.t('ui.ws.insights.kpi_unbilled')}
						</dt>
						<dd class="mt-1 text-2xl font-semibold tabular-nums">
							{workspace.t('ui.ws.insights.kpi_unbilled_value', { count: unbilled.count })}
						</dd>
						{#if unbilled.count}<dd class="text-muted-foreground text-xs">
								{workspace.t('ui.ws.insights.kpi_unbilled_hint', {
									amount: workspace.i18n.money(unbilled.estimate),
									date: unbilled.oldest
										? workspace.i18n.format(unbilled.oldest, { day: 'numeric', month: 'long' })
										: '',
								})}
							</dd>{/if}
					</div>
				</dl>

				<div class="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
					<section class="grid min-w-0 gap-4" aria-labelledby="insights-revenue">
						<div class="flex flex-wrap items-baseline gap-x-3">
							<h2 id="insights-revenue" class="text-base font-semibold">
								{workspace.t('ui.ws.insights.revenue_title')}
							</h2>
							<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.insights.revenue_hint')}</p>
						</div>
						<ol class="flex items-end gap-3 border-b pb-1" aria-label={workspace.t('ui.ws.insights.revenue_title')}>
							{#each series as point, index (point.range.from)}
								<li class="grid min-w-0 flex-1 justify-items-center gap-1.5 text-xs">
									<span class="font-medium tabular-nums">{workspace.i18n.number(Math.round(point.amount / 100))}</span>
									<div class="flex h-36 w-full items-end justify-center" aria-hidden="true">
										<span
											class="w-full max-w-9 rounded-t {index === series.length - 1
												? 'bg-foreground'
												: 'bg-muted-foreground/40'}"
											style:height="{Math.max(2, (point.amount / peak) * 100)}%"
										></span>
									</div>
									<span class="text-muted-foreground w-full truncate text-center" title={model.label(point.range)}>
										{model.shortLabel(point.range)}
									</span>
								</li>
							{/each}
						</ol>
					</section>

					<section class="grid min-w-0 content-start gap-3" aria-labelledby="insights-owed">
						<div class="flex items-center gap-2">
							<h2 id="insights-owed" class="flex-1 text-base font-semibold">
								{workspace.t('ui.ws.insights.receivables_title')}
							</h2>
							<a class="text-sm underline-offset-4 hover:underline" href={href('/finance')}>
								{workspace.t('ui.ws.insights.to_finance')}
							</a>
						</div>
						<div
							class="flex h-3 gap-0.5 overflow-hidden rounded-full"
							role="img"
							aria-label={receivables
								.map((b) => `${workspace.t(receivableLabels[b.bucket])}: ${workspace.i18n.money(b.amount)}`)
								.join(', ')}
						>
							{#each receivables as bucket, index (bucket.bucket)}
								{#if bucket.amount > 0}<span class={ageTone[index]} style:flex-grow={bucket.amount}></span>{/if}
							{/each}
							{#if owed === 0}<span class="bg-muted grow"></span>{/if}
						</div>
						<ul class="divide-y text-sm">
							{#each receivables as bucket, index (bucket.bucket)}
								<li class="grid grid-cols-[0.75rem_minmax(0,1fr)_auto_auto] items-center gap-3 py-2">
									<span class="size-2 rounded-full {ageTone[index]}" aria-hidden="true"></span>
									<span>{workspace.t(receivableLabels[bucket.bucket])}</span>
									<span class="text-muted-foreground tabular-nums">
										{workspace.t('ui.ws.insights.invoices_count', { count: bucket.count })}
									</span>
									<span class="min-w-24 text-end font-medium tabular-nums">{workspace.i18n.money(bucket.amount)}</span>
								</li>
							{/each}
						</ul>
					</section>
				</div>

				<InsightsTables {model} />
			{/if}
		{/snippet}
	</AsyncView>
</div>
