<script lang="ts">
	import Toggletip from '@clinks/ui/kit/Toggletip.svelte';
	import { klvCategoryLabels } from '#lib/features/care/care-services.svelte';
	import { klvCategories, type KlvCategory } from '@clinks/domain/care-services';
	import { Button } from '@clinks/ui/components/ui/button';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import type { ClientMonthRow } from '#lib/features/care/care-services.svelte';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** One row per client: visits, ordered and recorded minutes, deviation, amount and the month's state. */
	let {
		rows,
		actions,
	}: {
		rows: ClientMonthRow[];
		actions: {
			canClose: boolean;
			close: (row: ClientMonthRow) => void;
			reopen: (row: ClientMonthRow) => Promise<unknown>;
		};
	} = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const sum = (minutes: Record<KlvCategory, number>) => klvCategories.reduce((total, key) => total + minutes[key], 0);
	const split = (minutes: Record<KlvCategory, number>) =>
		klvCategories
			.filter((key) => minutes[key] > 0)
			.map((key) => `${key} ${minutes[key]}`)
			.join(' · ');
	function deviation(row: ClientMonthRow) {
		if (row.deviation === null) return workspace.t('ui.ws.care.no_order_short');
		const value = Math.round(row.deviation * 10_000);
		// A real minus, as the finance pages show negative amounts.
		return `${value > 0 ? '+' : value < 0 ? '− ' : ''}${workspace.i18n.percent(Math.abs(value))}`;
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div tabindex="0" role="region" aria-labelledby="{uid}-caption" class="bg-card overflow-x-auto rounded-xl border">
	<table class="w-full min-w-[46rem] text-sm">
		<caption id="{uid}-caption" class="sr-only">{workspace.t('ui.ws.care.table_caption')}</caption>
		<thead class="text-muted-foreground border-b text-left text-xs">
			<tr>
				<th scope="col" class="px-4 py-2.5 font-medium">{workspace.t('ui.ws.care.col_client')}</th>
				<th scope="col" class="px-3 py-2.5 text-right font-medium">{workspace.t('ui.ws.care.col_visits')}</th>
				<th scope="col" class="px-3 py-2.5 text-right font-medium">
					<span class="inline-flex items-center gap-0.5">
						{workspace.t('ui.ws.care.col_ordered')}
						<Toggletip label={workspace.t('ui.ws.care.codes_help')}>
							<dl class="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-left">
								{#each klvCategories as key (key)}<dt class="font-medium">{key}</dt>
									<dd>{workspace.t(klvCategoryLabels[key])}</dd>{/each}
							</dl>
						</Toggletip>
					</span>
				</th>
				<th scope="col" class="px-3 py-2.5 text-right font-medium">{workspace.t('ui.ws.care.col_recorded')}</th>
				<th scope="col" class="px-3 py-2.5 text-right font-medium">{workspace.t('ui.ws.care.col_deviation')}</th>
				<th scope="col" class="px-3 py-2.5 text-right font-medium">{workspace.t('ui.ws.care.col_amount')}</th>
				<th scope="col" class="px-4 py-2.5 text-right font-medium">{workspace.t('ui.ws.care.col_status')}</th>
			</tr>
		</thead>
		<tbody class="divide-y">
			{#each rows as row (row.partyId)}
				<tr>
					<th scope="row" class="px-4 py-3 text-left font-medium whitespace-nowrap">
						<a class="hover:underline" href={href(`/spitex/clients/${row.partyId}`)}>{row.name}</a>
					</th>
					<td class="px-3 py-3 text-right tabular-nums">{row.visits}</td>
					<td class="px-3 py-3 text-right tabular-nums">
						{sum(row.ordered)} min
						<span class="text-muted-foreground block text-xs whitespace-nowrap">{split(row.ordered)}</span>
					</td>
					<td class="px-3 py-3 text-right tabular-nums">
						{sum(row.recorded)} min
						<span class="text-muted-foreground block text-xs whitespace-nowrap">{split(row.recorded)}</span>
					</td>
					<td
						class="px-3 py-3 text-right whitespace-nowrap tabular-nums {row.needsReason
							? 'font-medium text-amber-800 dark:text-amber-300'
							: ''}"
					>
						{deviation(row)}
					</td>
					<td class="px-3 py-3 text-right whitespace-nowrap tabular-nums">{workspace.i18n.money(row.amount)}</td>
					<td class="px-4 py-3">
						<div class="flex items-center justify-end gap-2">
							{#if row.closed}
								<StatusBadge tone="success" label={workspace.t('ui.ws.care.status_closed')} />
								{#if actions.canClose}
									<Button variant="ghost" size="sm" onclick={() => actions.reopen(row)}>
										{workspace.t('ui.ws.care.reopen')}
									</Button>
								{/if}
							{:else}
								{#if row.needsReason}<StatusBadge tone="warning" label={workspace.t('ui.ws.care.needs_reason')} />{/if}
								{#if actions.canClose}
									<Button variant="outline" size="sm" onclick={() => actions.close(row)}>
										{workspace.t('ui.ws.care.close')}
									</Button>
								{/if}
							{/if}
						</div>
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>
