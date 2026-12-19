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
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import ToggleChoice from '#lib/components/common/ToggleChoice.svelte';
	import RevenueComparison from './RevenueComparison.svelte';
	import ClientRevenue from './ClientRevenue.svelte';
	import InsightsTables from './InsightsTables.svelte';
	import { Insights, periodLabels, receivableLabels } from '#lib/features/insights/insights.svelte';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Auswertungen: the management's overview of a week, month, quarter or year. */
	const workspace = useWorkspace();
	const model = new Insights(workspace);
	onMount(() => model.resource.connect());
	onMount(() => model.day.connect());

	const revenue = $derived(model.revenue);
	const revenueContext = $derived.by(() => {
		if (revenue.comparison?.provisional)
			return workspace.t('ui.ws.insights.provisional', { date: workspace.i18n.date(model.day.value) });
		if (revenue.change === null) return undefined;
		return workspace.t('ui.ws.insights.kpi_change', {
			change: (revenue.change > 0 ? '+' : '') + percent(revenue.change),
		});
	});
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
		<div class="grid gap-1">
			<h1 class="text-lg leading-8 font-semibold tracking-tight">{workspace.t('ui.ws.insights.title')}</h1>
			<!-- How the practice runs; the bookkeeping (payments, expenses, VAT) is in Finanzen › Buchhaltung. -->
			<p class="text-muted-foreground text-sm">
				{workspace.t('ui.ws.insights.scope')}
				<a
					class="text-foreground inline-flex min-h-6 items-center underline underline-offset-4"
					href={href('/finance/reports')}
				>
					{workspace.t('ui.ws.insights.to_bookkeeping')}
				</a>
			</p>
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
				<StatGroup
					label={workspace.t('ui.ws.insights.key_figures')}
					wide={[revenue.current, owed].some((n) => workspace.i18n.money(n).length > 12)}
				>
					<StatTile
						stat={{
							label: workspace.t('ui.ws.insights.kpi_revenue'),
							value: workspace.i18n.money(revenue.current),
							sub: revenueContext,
							tone: revenue.change !== null && revenue.change < 0 ? 'warning' : 'default',
						}}
					/>
					<StatTile
						stat={{
							label: workspace.t('ui.ws.insights.kpi_owed'),
							value: workspace.i18n.money(owed),
							sub: workspace.t('ui.ws.insights.kpi_owed_hint', {
								count: receivables.reduce((sum, b) => sum + b.count, 0),
								late: receivables[2].count,
							}),
						}}
					/>
					{#if model.showsTeam}
						<StatTile
							stat={{
								label: workspace.t('ui.ws.insights.kpi_utilization'),
								value: average === null ? '–' : percent(average),
								sub: workspace.t('ui.ws.insights.kpi_utilization_hint'),
							}}
						/>
					{:else}
						<StatTile
							stat={{
								label: workspace.t('ui.ws.insights.kpi_overdue'),
								value: String(model.overdue.length),
								tone: model.overdue.length > 0 ? 'danger' : 'default',
							}}
						/>
					{/if}
					{#if model.showsAppointments}<StatTile
							stat={{
								label: workspace.t('ui.ws.insights.kpi_unbilled'),
								value: workspace.t('ui.ws.insights.kpi_unbilled_value', { count: unbilled.count }),
								sub: unbilled.count
									? workspace.t('ui.ws.insights.kpi_unbilled_hint', {
											amount: workspace.i18n.money(unbilled.estimate),
											date: unbilled.oldest
												? workspace.i18n.format(unbilled.oldest, { day: 'numeric', month: 'long' })
												: '',
										})
									: undefined,
							}}
						/>
					{/if}
				</StatGroup>

				<div class="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
					<section
						class="@container/series grid min-w-0 grid-cols-1 content-start gap-4"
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

					<section class="grid min-w-0 content-start gap-3" aria-labelledby="insights-owed">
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
									<span class="min-w-24 text-end font-medium tabular-nums">{workspace.i18n.money(bucket.amount)}</span>
								</li>
							{/each}
						</ul>
					</section>
				</div>

				<ClientRevenue {model} />
				<InsightsTables {model} />
			{/if}
		{/snippet}
	</AsyncView>
</div>
