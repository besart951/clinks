<script lang="ts">
	import { Progress } from '@clinks/ui/components/ui/progress';
	import { klvCategories } from '@clinks/domain/care-services';
	import { klvCategoryLabels } from '#lib/features/care/care-data';
	import { type ClientMonthRow } from '#lib/features/care/care-months.svelte';
	import { consumptionStage } from '@clinks/domain/care-budget';
	import { balanceLabel } from '#lib/features/care/balance-label';
	import { useWorkspace } from '#lib/workspace.svelte';
	let { row }: { row: ClientMonthRow } = $props();
	const workspace = useWorkspace();
</script>

<dl
	class="grid min-w-0 gap-3 text-sm wrap-anywhere @[44rem]:grid-cols-3"
	aria-label={workspace.t('ui.ws.care.balance_details', { client: row.name })}
>
	{#each klvCategories as key (key)}
		{@const value = row.budget.categories[key]}
		{@const stage = consumptionStage(value)}
		{@const category = workspace.t(klvCategoryLabels[key])}
		<div class="grid min-w-0 content-start gap-1">
			<dt class="font-medium">{category}</dt>
			<dd class="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[13px] tabular-nums">
				{#if value.remaining !== null && value.ordered > 0}
					{@const minutes = workspace.t('ui.ws.care.balance_usage', { used: value.recorded, ordered: value.ordered })}
					{@const percent = workspace.i18n.percent(Math.round((value.recorded * 10_000) / value.ordered))}
					<div class="mb-0.5 flex min-w-0 basis-full items-center gap-3">
						<Progress
							max={value.ordered}
							value={Math.min(value.recorded, value.ordered)}
							aria-label={category}
							aria-valuetext={workspace.t('ui.ws.care.usage_value', { minutes, percent })}
							class="bg-foreground/15 h-1.5 min-w-0 flex-1 [&>[data-slot=progress-indicator]]:transition-none {stage !==
							null
								? '[&>[data-slot=progress-indicator]]:bg-amber-700 dark:[&>[data-slot=progress-indicator]]:bg-amber-300'
								: '[&>[data-slot=progress-indicator]]:bg-foreground/70'}"
						/>
						<span class="min-w-[7ch] shrink-0 text-end font-medium">{percent}</span>
					</div>
					<span class="text-muted-foreground">{minutes}</span>
				{/if}
				{#if value.remaining === null}
					<span>{workspace.t('ui.ws.care.balance_actual', { used: value.recorded })}</span>
				{:else}
					<span class={stage !== null && value.recorded > 0 ? 'font-medium text-amber-800 dark:text-amber-300' : ''}>
						{#if stage === 80 || stage === 90}
							{workspace.t(stage === 80 ? 'ui.ws.care.balance_low' : 'ui.ws.care.balance_almost_used')} ·
						{/if}
						{stage === 100 ? workspace.t('ui.ws.care.balance_used') : balanceLabel(workspace, value)}
					</span>
				{/if}
			</dd>
		</div>
	{/each}
</dl>
