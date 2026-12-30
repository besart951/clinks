<script lang="ts">
	import { onMount } from 'svelte';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { Button } from '@clinks/ui/components/ui/button';
	import type { Insights } from '#lib/features/insights/insights.svelte';
	import type { Figure } from '#lib/features/insights/figures';
	import { appointmentPath } from '#lib/features/calendar/appointment-heading';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { href } from '#lib/navigation';
	import ClientRevenue from './ClientRevenue.svelte';
	import InsightsTables from './InsightsTables.svelte';
	import RevenueComparison from './RevenueComparison.svelte';

	let { model, figure }: { model: Insights; figure: Figure } = $props();
	const workspace = useWorkspace();
	let heading: HTMLHeadingElement;
	let summary: HTMLDivElement;

	onMount(() => {
		heading.focus({ preventScroll: true });
		// The router restores the scroll position after mount. Keep the chosen amount with its heading.
		const frame = requestAnimationFrame(() => {
			if (document.activeElement === heading) summary.scrollIntoView({ block: 'nearest' });
		});
		return () => cancelAnimationFrame(frame);
	});

	const lines = $derived.by(() => {
		if (figure.key === 'owed')
			return model.report.balances.map(({ invoice, balance, name }) => ({
				id: invoice.id,
				path: '/finance/invoices/' + invoice.id,
				title: invoice.number,
				caption: [name, workspace.t('ui.ws.insights.due_on', { date: workspace.i18n.date(invoice.dueDate) })]
					.filter(Boolean)
					.join(' · '),
				value: workspace.i18n.money(balance),
			}));
		if (figure.key === 'unbilled')
			return model.report.pending.map(({ visit, name, estimate }) => ({
				id: visit.id,
				path: appointmentPath(visit),
				title:
					name || workspace.t(visit.kind === 'spitex' ? 'ui.ws.calendar.kind_spitex' : 'ui.ws.calendar.kind_physio'),
				caption: workspace.i18n.dateTime(visit.start),
				value: workspace.t('ui.ws.insights.estimate', { amount: workspace.i18n.money(estimate) }),
			}));
		return [];
	});
</script>

<section class="grid min-w-0 grid-cols-1 gap-4" aria-labelledby="insight-detail">
	<div class="grid min-w-0 grid-cols-1 gap-4 max-md:landscape:gap-2" bind:this={summary}>
		<div class="flex flex-wrap items-center gap-3">
			<Button variant="outline" href={href(model.path())}>
				<ChevronLeft aria-hidden="true" />{workspace.t('ui.ws.insights.overview')}
			</Button>
			<h2 id="insight-detail" tabindex="-1" bind:this={heading} class="text-base font-semibold">
				{figure.label}
			</h2>
		</div>
		<div
			class="bg-card flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-xl border px-4 py-3 max-md:landscape:grid max-md:landscape:grid-cols-[fit-content(50%)_1fr] max-md:landscape:items-center max-md:landscape:py-2"
		>
			<p class="min-w-0 text-xl font-semibold wrap-anywhere tabular-nums">{figure.value}</p>
			<p class="text-muted-foreground text-sm max-md:landscape:text-end max-md:landscape:text-balance">{figure.sub}</p>
		</div>
	</div>
	{#if figure.key === 'revenue'}
		{#if model.report.revenue.comparison}<RevenueComparison comparison={model.report.revenue.comparison} />{/if}
		<ClientRevenue {model} />
	{:else if figure.key === 'team'}
		<InsightsTables {model} />
	{:else}
		<div class="bg-card @container rounded-xl border">
			<h3 class="border-b px-4 py-3 text-sm font-semibold">
				{workspace.t(figure.key === 'owed' ? 'ui.ws.insights.owed_detail' : 'ui.ws.insights.pending_title')}
			</h3>
			{#if lines.length}
				<ul class="divide-y">
					{#each lines as row (row.id)}
						<li>
							<a
								href={href(row.path)}
								class="hover:bg-accent grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 text-sm @min-[28rem]:grid-cols-[minmax(0,1fr)_auto_auto]"
							>
								<span class="grid min-w-0 gap-1 wrap-anywhere">
									<span class="font-medium">{row.title}</span>
									<span class="text-muted-foreground text-xs">{row.caption}</span>
								</span>
								<span
									class="col-start-1 row-start-2 font-medium wrap-anywhere tabular-nums @min-[28rem]:col-start-2 @min-[28rem]:row-start-1"
								>
									{row.value}
								</span>
								<ChevronRight
									class="text-muted-foreground col-start-2 row-span-2 row-start-1 size-4 @min-[28rem]:col-start-3 @min-[28rem]:row-span-1"
									aria-hidden="true"
								/>
							</a>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-muted-foreground p-4 text-sm">
					{workspace.t(
						figure.key === 'owed'
							? model.report.hasInvoices
								? 'ui.ws.insights.owed_empty'
								: 'ui.ws.insights.no_records'
							: model.report.hasAppointments
								? 'ui.ws.insights.pending_empty'
								: 'ui.ws.insights.no_period',
					)}
				</p>
			{/if}
		</div>
	{/if}
</section>
