<script lang="ts">
	import ChartColumn from '@lucide/svelte/icons/chart-column';
	import ReceiptText from '@lucide/svelte/icons/receipt-text';
	import ChartBar from '@lucide/svelte/icons/chart-bar';

	import MonthlyChart from '#lib/components/finance/MonthlyChart.svelte';
	import { href } from '#lib/navigation';
	import { onMount } from 'svelte';
	import * as Card from '@clinks/ui/components/ui/card';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import AccessLabel from '#lib/components/common/AccessLabel.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import ModuleGate from '#lib/components/common/ModuleGate.svelte';
	import FinanceNav from '#lib/components/finance/FinanceNav.svelte';
	import { ReportsModel } from '#lib/features/finance/reports.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new ReportsModel(workspace);
	onMount(() => model.resource.connect());

	function monthLabel(month: string) {
		return workspace.i18n.format(`${month}-01`, { month: 'short' });
	}
</script>

<svelte:head><title>{workspace.t('ui.ws.finance.reports')} · CLinks</title></svelte:head>

<ModuleGate module="finance" permission="finance.read">
	<PageHeader title={workspace.t('ui.ws.module.finance')}>
		{#snippet actions()}{#if !workspace.session.can('finance.write')}<AccessLabel access="view" />{/if}{/snippet}
	</PageHeader>
	<FinanceNav />
	<!-- Bookkeeping here; how the practice runs (revenue invoiced, open invoices, utilization) is in «Auswertungen». -->
	<p class="text-muted-foreground mb-4 text-sm">
		{workspace.t('ui.ws.report.scope')}
		<a class="text-foreground underline underline-offset-4" href={href('/insights')}>
			{workspace.t('ui.ws.report.to_insights')}
		</a>
	</p>
	<AsyncView resource={model.resource} skeleton="cards">
		{#snippet children(report)}
			<div class="mb-6 grid gap-4 sm:grid-cols-3">
				<Card.Root>
					<Card.Content>
						<p class="text-muted-foreground text-sm">{workspace.t('ui.ws.report.revenue_year')}</p>
						<p class="text-2xl font-semibold tabular-nums">{workspace.i18n.money(report.yearRevenue)}</p>
					</Card.Content>
				</Card.Root>
				<Card.Root>
					<Card.Content>
						<p class="text-muted-foreground text-sm">{workspace.t('ui.ws.report.expenses_year')}</p>
						<p class="text-2xl font-semibold tabular-nums">{workspace.i18n.money(report.yearExpenses)}</p>
					</Card.Content>
				</Card.Root>
				<Card.Root>
					<Card.Content>
						<p class="text-muted-foreground text-sm">{workspace.t('ui.ws.report.result_year')}</p>
						<p
							class="text-2xl font-semibold tabular-nums {report.yearRevenue - report.yearExpenses < 0
								? 'text-destructive'
								: 'text-emerald-600'}"
						>
							{workspace.i18n.money(report.yearRevenue - report.yearExpenses)}
						</p>
					</Card.Content>
				</Card.Root>
			</div>
			<div class="grid gap-6 lg:grid-cols-3">
				<Card.Root class="lg:col-span-2">
					<Card.Header>
						<Card.Title>
							<h2 class="flex items-center gap-2 text-sm font-semibold">
								<ChartColumn aria-hidden="true" class="size-4 shrink-0" />{workspace.t('ui.ws.report.monthly')}
							</h2>
						</Card.Title>
						<Card.Description class="flex flex-wrap gap-x-4 gap-y-1">
							<span class="flex items-center gap-1.5">
								<span class="size-2.5 rounded-sm bg-teal-600"></span>{workspace.t('ui.ws.report.payments_received')}
							</span><span class="flex items-center gap-1.5">
								<span class="size-2.5 rounded-sm bg-zinc-400"></span>{workspace.t('ui.ws.finance.expenses')}
							</span>
						</Card.Description>
					</Card.Header>
					<Card.Content>
						<MonthlyChart months={report.months} label={workspace.t('ui.ws.report.monthly')} />
						<!-- The values behind the bars, for everyone: no hovering needed. -->
						<details class="mt-3">
							<summary class="text-muted-foreground cursor-pointer text-sm max-md:min-h-11 max-md:content-center">
								{workspace.t('ui.ws.report.show_values')}
							</summary>
							<table class="mt-2 w-full text-xs tabular-nums sm:text-sm">
								<caption class="sr-only">{workspace.t('ui.ws.report.monthly')}</caption>
								<thead class="text-muted-foreground text-xs">
									<tr>
										<th scope="col" class="py-1 text-left font-medium">{workspace.t('ui.ws.calendar.view_month')}</th>
										<th scope="col" class="py-1 pl-1 text-right font-medium wrap-anywhere">
											{workspace.t('ui.ws.report.payments_received')}
										</th>
										<th scope="col" class="py-1 pl-1 text-right font-medium wrap-anywhere">
											{workspace.t('ui.ws.finance.expenses')}
										</th>
									</tr>
								</thead>
								<tbody class="divide-y">
									{#each report.months as month (month.month)}<tr>
											<th scope="row" class="py-1 text-left font-normal">{monthLabel(month.month)}</th>
											<td class="py-1 pl-1 text-right">{workspace.i18n.money(month.revenue)}</td>
											<td class="py-1 pl-1 text-right">{workspace.i18n.money(month.expenses)}</td>
										</tr>{/each}
								</tbody>
							</table>
						</details>
					</Card.Content>
				</Card.Root>
				<Card.Root>
					<Card.Header>
						<Card.Title>
							<h2 class="flex items-center gap-2 text-sm font-semibold">
								<ReceiptText aria-hidden="true" class="size-4 shrink-0" />
								{workspace.t('ui.ws.report.vat', { quarter: report.quarter.label })}
							</h2>
						</Card.Title><Card.Description>{workspace.t('ui.ws.report.vat_text')}</Card.Description>
					</Card.Header>
					<Card.Content>
						<dl class="space-y-2 text-sm tabular-nums">
							{#each report.quarter.output as share (share.rate)}<div class="flex justify-between">
									<dt>{workspace.t('ui.ws.report.output_vat', { rate: workspace.i18n.percent(share.rate) })}</dt>
									<dd>{workspace.i18n.money(share.vat)}</dd>
								</div>{/each}
							<div class="flex justify-between">
								<dt>{workspace.t('ui.ws.expense.input_vat')}</dt>
								<dd>{workspace.i18n.money(-report.quarter.input)}</dd>
							</div>
							<!-- More input tax than VAT owed is a credit, not a negative amount to pay. -->
							<div class="flex justify-between border-t pt-2 font-semibold">
								<dt>
									{workspace.t(report.quarter.payable < 0 ? 'ui.ws.report.vat_credit' : 'ui.ws.report.vat_payable')}
								</dt>
								<dd>{workspace.i18n.money(Math.abs(report.quarter.payable))}</dd>
							</div>
						</dl>
					</Card.Content>
				</Card.Root>
				<Card.Root class="lg:col-span-2">
					<Card.Header>
						<Card.Title>
							<h2 class="flex items-center gap-2 text-sm font-semibold">
								<ChartBar aria-hidden="true" class="size-4 shrink-0" />{workspace.t('ui.ws.report.categories')}
							</h2>
						</Card.Title>
					</Card.Header>
					<Card.Content>
						{@const top = Math.max(...report.categories.map((entry) => entry.amount), 1)}
						<ul class="space-y-2 text-sm">
							{#each report.categories as entry (entry.category)}
								<li
									class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[8rem_1fr_6rem]"
								>
									<span>{workspace.t(`ui.ws.expense.category_${entry.category}`)}</span>
									<span class="bg-muted col-span-2 row-start-2 h-2 rounded-full sm:col-span-1 sm:row-auto">
										<span class="block h-2 rounded-full bg-zinc-500" style:width="{(entry.amount / top) * 100}%"></span>
									</span>
									<span class="text-right tabular-nums">{workspace.i18n.money(entry.amount)}</span>
								</li>
							{/each}
						</ul>
					</Card.Content>
				</Card.Root>
			</div>
		{/snippet}
	</AsyncView>
</ModuleGate>
