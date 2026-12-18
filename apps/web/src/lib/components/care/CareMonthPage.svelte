<script lang="ts">
	import StatGroup from '#lib/components/common/StatGroup.svelte';
	import StatTile from '#lib/components/common/StatTile.svelte';
	import { onMount } from 'svelte';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import ClipboardList from '@lucide/svelte/icons/clipboard-list';
	import { Button } from '@clinks/ui/components/ui/button';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import {
		CareMonths,
		careHours,
		klvCategoryLabels,
		type ClientMonthRow,
	} from '#lib/features/care/care-services.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import CareMonthClose from './CareMonthClose.svelte';
	import CareMonthTable from './CareMonthTable.svelte';

	/** Spitex › Leistungen: the month's recorded minutes per KLV category and per client, closed client by client. */
	const workspace = useWorkspace();
	const hours = (minutes: number) => careHours(workspace.i18n.locale, minutes);
	const model = new CareMonths(workspace);
	const monthLabel = $derived(workspace.i18n.format(model.month, { month: 'long', year: 'numeric' }));
	const total = $derived(model.totals.reduce((sum, row) => sum + row.amount, 0));
	const reasons = $derived(model.rows.filter((row) => !row.closed && row.needsReason).length);
	let closing = $state<ClientMonthRow[] | null>(null);
	onMount(() => model.resource.connect());
</script>

<div class="mb-4 flex items-center gap-1">
	<Button variant="ghost" size="icon" aria-label={workspace.t('ui.ws.care.month_prev')} onclick={() => model.shift(-1)}>
		<ChevronLeft class="size-4" />
	</Button>
	<h2 class="min-w-36 text-center text-base font-semibold capitalize" aria-live="polite">{monthLabel}</h2>
	<Button variant="ghost" size="icon" aria-label={workspace.t('ui.ws.care.month_next')} onclick={() => model.shift(1)}>
		<ChevronRight class="size-4" />
	</Button>
</div>

<AsyncView resource={model.resource} skeleton="list">
	{#if model.rows.length === 0 && workspace.sync && !workspace.sync.lastSyncedAt}
		<p class="text-muted-foreground py-8 text-center text-sm" role="status" aria-busy={!workspace.network.offline}>
			{workspace.t(workspace.network.offline ? 'ui.ws.sync.unavailable' : 'ui.ws.sync.initial')}
		</p>
	{:else if model.rows.length === 0}
		<EmptyState
			icon={ClipboardList}
			title={workspace.t('ui.ws.care.empty_title')}
			description={workspace.t('ui.ws.care.empty_text')}
		/>
	{:else}
		<StatGroup label={workspace.t('ui.ws.care.key_figures')} max={3}>
			<StatTile
				stat={{
					label: workspace.t('ui.ws.care.kpi_open'),
					value: workspace.t('ui.ws.care.kpi_open_value', { count: model.open, total: model.rows.length }),
					tone: model.open > 0 ? 'warning' : 'default',
				}}
			/>
			<StatTile
				stat={{
					label: workspace.t('ui.ws.care.needs_reason'),
					value: String(reasons),
					tone: reasons ? 'warning' : 'default',
				}}
			/>
			<StatTile stat={{ label: workspace.t('ui.ws.care.kpi_amount'), value: workspace.i18n.money(total) }} />
		</StatGroup>
		<details class="bg-card mb-3 rounded-xl border px-3 text-sm">
			<summary class="cursor-pointer py-2.5 font-medium">{workspace.t('ui.ws.care.categories_summary')}</summary>
			<StatGroup label={workspace.t('ui.ws.care.categories_summary')} max={3}>
				{#each model.totals as row (row.category)}
					<StatTile
						stat={{
							label: workspace.t(klvCategoryLabels[row.category]),
							value: workspace.t('ui.ws.care.hours', { hours: hours(row.minutes) }),
							sub: workspace.i18n.money(row.amount),
						}}
					/>
				{/each}
			</StatGroup>
		</details>
		<CareMonthTable
			rows={model.rows}
			actions={{
				canClose: workspace.session.can('spitex.release'),
				close: (rows) => (closing = rows),
				reopen: (row) => model.reopen(row),
			}}
		/>
	{/if}
</AsyncView>

<CareMonthClose bind:request={closing} month={monthLabel} onclose={(rows, reason) => model.closeAll(rows, reason)} />
