<!--
	Payments received and expenses per month as pairs of bars. Each month is a button: hover, focus or a tap shows its
	values; the month names stay readable on a phone, where the year scrolls sideways and its edge fades instead of
	cutting a month in half.
-->
<script lang="ts">
	import Toggletip from '@clinks/ui/kit/Toggletip.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { months, label }: { months: { month: string; revenue: number; expenses: number }[]; label: string } = $props();
	const workspace = useWorkspace();
	const max = $derived(Math.max(1, ...months.flatMap((month) => [month.revenue, month.expenses])));
	const monthLabel = (month: string) => workspace.i18n.format(`${month}-01`, { month: 'short' });
	const share = (value: number) => `${Math.max(value > 0 ? 2 : 0, (value / max) * 100)}%`;
</script>

<div class="@container">
	<!-- svelte-ignore a11y_no_noninteractive_tabindex (a scrolling region must be reachable by keyboard) -->
	<div
		class="overflow-x-auto pb-1 [mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)] @2xl:[mask-image:none]"
		tabindex="0"
		role="region"
		aria-label={label}
	>
		<ol class="flex min-w-[34rem] items-end gap-1.5 border-b">
			{#each months as month (month.month)}
				<li class="grid min-w-0 flex-1 justify-items-center gap-1 pb-1">
					<Toggletip
						label={workspace.t('ui.ws.report.month_values', {
							month: workspace.i18n.format(`${month.month}-01`, { month: 'long', year: 'numeric' }),
							revenue: workspace.i18n.money(month.revenue),
							expenses: workspace.i18n.money(month.expenses),
						})}
					>
						{#snippet trigger()}
							<span class="flex h-40 w-10 items-end justify-center gap-0.5 rounded-md px-1 hover:bg-muted/60">
								<span class="w-3.5 rounded-t-sm bg-teal-600" style:height={share(month.revenue)}></span>
								<span class="w-3.5 rounded-t-sm bg-zinc-400" style:height={share(month.expenses)}></span>
							</span>
						{/snippet}
						<p class="font-medium">
							{workspace.i18n.format(`${month.month}-01`, { month: 'long', year: 'numeric' })}
						</p>
						<dl class="mt-1 grid grid-cols-[auto_auto] gap-x-3 tabular-nums">
							<dt>{workspace.t('ui.ws.report.payments_received')}</dt>
							<dd class="text-end">{workspace.i18n.money(month.revenue)}</dd>
							<dt>{workspace.t('ui.ws.finance.expenses')}</dt>
							<dd class="text-end">{workspace.i18n.money(month.expenses)}</dd>
						</dl>
					</Toggletip>
					<span class="text-muted-foreground text-xs" aria-hidden="true">{monthLabel(month.month)}</span>
				</li>
			{/each}
		</ol>
	</div>
</div>
