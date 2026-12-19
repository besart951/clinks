<script lang="ts">
	import { klvCategories } from '@clinks/domain/care-services';
	import { klvCategoryLabels, type ClientMonthRow } from '#lib/features/care/care-services.svelte';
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
		<div class="grid min-w-0 content-start gap-1">
			<dt class="font-medium">{workspace.t(klvCategoryLabels[key])}</dt>
			<dd class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[13px] tabular-nums">
				{#if value.ordered}
					<span class="text-muted-foreground">
						{workspace.t('ui.ws.care.balance_usage', { used: value.recorded, ordered: value.ordered })}
					</span>
				{/if}
				{#if value.remaining === null}
					<span>{workspace.t('ui.ws.care.balance_actual', { used: value.recorded })}</span>
				{:else}
					<span class={value.remaining < 0 ? 'font-medium text-amber-800 dark:text-amber-300' : ''}>
						{value.ordered > 0 && value.remaining === 0
							? workspace.t('ui.ws.care.balance_used')
							: balanceLabel(workspace, value)}
					</span>
				{/if}
			</dd>
		</div>
	{/each}
</dl>
