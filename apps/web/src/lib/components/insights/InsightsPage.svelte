<script lang="ts">
	import Clock from '@lucide/svelte/icons/clock';

	import StatGroup from '#lib/components/common/StatGroup.svelte';
	import StatTile from '#lib/components/common/StatTile.svelte';
	import { onMount } from 'svelte';
	import ChartColumn from '@lucide/svelte/icons/chart-column';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Download from '@lucide/svelte/icons/download';
	import { insightPeriods } from '@clinks/domain/insights';
	import { Button } from '@clinks/ui/components/ui/button';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import { figures } from '#lib/features/insights/figures';
	import InsightDetail from './InsightDetail.svelte';
	import ToggleChoice from '#lib/components/common/ToggleChoice.svelte';
	import RevenueComparison from './RevenueComparison.svelte';
	import ClientRevenue from './ClientRevenue.svelte';
	import InsightsTables from './InsightsTables.svelte';
	import { Insights } from '#lib/features/insights/insights.svelte';
	import { periodLabels, receivableLabels } from '#lib/features/insights/labels';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Auswertungen: the management's overview of a week, month, quarter or year. */
	const workspace = useWorkspace();
	const model = new Insights(workspace);
	onMount(() => model.resource.connect());
	onMount(() => model.day.connect());

	const revenue = $derived(model.report.revenue);
	const cards = $derived(figures(model, workspace));
	const selected = $derived(cards.find((c) => c.key === model.detail));
	const series = $derived(model.report.series);
	const peak = $derived(Math.max(1, ...series.map((p) => p.amount)));
	const receivables = $derived(model.report.receivables);
	const owed = $derived(receivables.reduce((sum, b) => sum + b.amount, 0));
	const ageTone = ['bg-foreground', 'bg-muted-foreground', 'bg-amber-600'];
</script>

<div class="mx-auto grid w-full max-w-6xl grid-cols-[minmax(0,1fr)] gap-6">
	<header class="flex flex-wrap items-center gap-3">
		<div class="grid gap-1">
			<h1 class="text-lg max-md:text-[1.375rem] leading-8 font-semibold tracking-tight">
				{workspace.t('ui.ws.insights.title')}
			</h1>
			{#if model.access.finance}
				<p class="text-muted-foreground max-w-2xl text-sm">
					{workspace.t('ui.ws.insights.draft_help')}
					<a
						class="touch-target text-foreground inline-flex min-h-6 items-center underline underline-offset-4"
						href={href('/finance/reports')}
					>
						{workspace.t('ui.ws.insights.to_bookkeeping')}
					</a>
				</p>
			{:else}
				<p class="text-muted-foreground text-sm">{workspace.t('ui.ws.insights.team_scope')}</p>
			{/if}
		</div>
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
				onchange={(value) => model.period(insightPeriods.find((kind) => kind === value) ?? 'month')}
			/>
			<div class="flex items-center gap-1 max-md:grow max-md:justify-between">
				<Button
					variant="ghost"
					size="icon-sm"
					class="touch-target"
					aria-label={workspace.t('ui.ws.insights.prev')}
					onclick={() => model.shift(-1)}
				>
					<ChevronLeft />
				</Button>
				<p class="min-w-32 text-center text-sm font-medium max-md:min-w-0 max-md:wrap-anywhere" aria-live="polite">
					{model.label()}
				</p>
				<Button
					variant="ghost"
					size="icon-sm"
					class="touch-target"
					aria-label={workspace.t('ui.ws.insights.next')}
					onclick={() => model.shift(1)}
				>
					<ChevronRight />
				</Button>
			</div>
			<Button
				variant="outline"
				class="max-md:grow"
				disabled={model.resource.status !== 'ready' || !model.report.ready}
				onclick={() => model.download()}
			>
				<Download />{workspace.t('ui.ws.insights.export')}
			</Button>
		</div>
	</header>

	<AsyncView resource={model.resource}>
		{#if selected}
			{#key selected.key}<InsightDetail {model} figure={selected} />{/key}
		{:else}
			<StatGroup
				label={workspace.t('ui.ws.insights.key_figures')}
				wide={cards.some((c) => c.value.length > 12)}
				max={cards.length === 3 ? 3 : 4}
			>
				{#each cards as card (card.key)}
					<StatTile
						stat={{
							...card,
							linkLabel: workspace.t('ui.ws.insights.view_value', { name: card.label, value: card.value }),
						}}
						href={model.path(card.key)}
					/>
				{/each}
			</StatGroup>
			{#if model.access.finance && model.report.hasInvoices}
				<div class="grid grid-cols-[minmax(0,1fr)] gap-8 max-md:gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
					<section
						class="mobile-panel max-md:p-4 @container/series grid min-w-0 grid-cols-1 content-start gap-4"
						aria-labelledby="insights-revenue"
					>
						<div class="flex flex-wrap items-baseline gap-x-3">
							<h2 id="insights-revenue" class="flex items-center gap-2 text-sm font-semibold">
								<ChartColumn aria-hidden="true" class="size-4 shrink-0" />
								{workspace.t('ui.ws.insights.revenue_title')}
							</h2>
							<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.insights.revenue_hint')}</p>
						</div>
						<ol
							class="grid gap-3 border-b pb-1 @min-[32rem]/series:flex @min-[32rem]/series:items-end"
							aria-label={workspace.t('ui.ws.insights.revenue_title')}
						>
							{#each series as point, index (point.range.from)}
								<li
									class="grid min-w-0 flex-1 grid-cols-[3.75rem_minmax(0,1fr)_5.25rem] items-center gap-1.5 text-xs @min-[32rem]/series:grid-cols-1 @min-[32rem]/series:justify-items-center"
								>
									<span
										class="text-muted-foreground w-full @min-[32rem]/series:order-3 @min-[32rem]/series:text-center"
										title={model.label(point.range)}
									>
										{model.shortLabel(point.range)}
									</span>
									<div
										class="flex h-2 w-full items-end @min-[32rem]/series:h-36 @min-[32rem]/series:justify-center"
										aria-hidden="true"
									>
										<span
											class="h-full w-(--share) rounded-e @min-[32rem]/series:h-(--share) @min-[32rem]/series:w-full @min-[32rem]/series:max-w-9 @min-[32rem]/series:rounded-none @min-[32rem]/series:rounded-t {index ===
											series.length - 1
												? 'bg-foreground'
												: 'bg-muted-foreground/40'}"
											style:--share="{Math.max(2, (point.amount / peak) * 100)}%"
										></span>
									</div>
									<span class="text-end font-medium tabular-nums @min-[32rem]/series:order-first">
										{workspace.i18n.number(Math.round(point.amount / 100))}
									</span>
								</li>
							{/each}
						</ol>
						{#if revenue.comparison}
							<RevenueComparison comparison={revenue.comparison} />
						{/if}
					</section>

					<section class="mobile-panel grid min-w-0 content-start gap-3 max-md:p-4" aria-labelledby="insights-owed">
						<div class="flex items-center gap-2">
							<h2 id="insights-owed" class="flex-1 flex items-center gap-2 text-sm font-semibold">
								<Clock aria-hidden="true" class="size-4 shrink-0" />
								{workspace.t('ui.ws.insights.receivables_title')}
							</h2>
							<a
								class="inline-flex min-h-6 items-center text-sm underline-offset-4 hover:underline pointer-coarse:min-h-11"
								href={href('/finance')}
							>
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
									<span class="min-w-24 text-end font-medium tabular-nums">
										{workspace.i18n.money(bucket.amount)}
									</span>
								</li>
							{/each}
						</ul>
					</section>
				</div>

				<ClientRevenue {model} />
			{/if}
			<InsightsTables {model} />
		{/if}
	</AsyncView>
</div>
