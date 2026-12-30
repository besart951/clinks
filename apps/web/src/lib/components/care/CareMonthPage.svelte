<script lang="ts">
	import ToggleChoice from '#lib/components/common/ToggleChoice.svelte';
	import StatGroup from '#lib/components/common/StatGroup.svelte';
	import StatTile from '#lib/components/common/StatTile.svelte';
	import { onMount } from 'svelte';
	import FileSpreadsheet from '@lucide/svelte/icons/file-spreadsheet';
	import { canExportMonth, exportMonth, type MonthFilter } from '#lib/features/care/month-export';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import ClipboardList from '@lucide/svelte/icons/clipboard-list';
	import { Button } from '@clinks/ui/components/ui/button';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import { CareMonths, type ClientMonthRow } from '#lib/features/care/care-months.svelte';
	import { careHours, klvCategoryLabels } from '#lib/features/care/care-data';
	import { useWorkspace } from '#lib/workspace.svelte';
	import CareMonthClose from './CareMonthClose.svelte';
	import CareMonthTable from './CareMonthTable.svelte';
	import MissingServices from './MissingServices.svelte';
	import MissingReports from './MissingReports.svelte';
	import { mayReviewReports } from '#lib/features/care/visit-reports.svelte';

	/** Spitex › Leistungen: the month's recorded minutes per KLV category and per client, closed client by client. */
	const workspace = useWorkspace();
	const uid = $props.id();
	let filter = $state<MonthFilter>('all');
	const hours = (minutes: number) => careHours(workspace.i18n.locale, minutes);
	const model = new CareMonths(workspace);
	const monthLabel = $derived(workspace.i18n.format(model.month, { month: 'long', year: 'numeric' }));
	const total = $derived(model.totals.reduce((sum, row) => sum + row.amount, 0));
	const reasons = $derived(model.rows.filter((row) => !row.closed && row.needsReason).length);
	let closing = $state<ClientMonthRow[] | null>(null);
	const visible = $derived(
		model.rows.filter((row) => filter === 'all' || (filter === 'open' ? !row.closed : !!row.closed)),
	);
	const subtotal = $derived(visible.reduce((sum, row) => sum + row.amount, 0));

	const report = $derived({
		ready: model.resource.status === 'ready',
		month: model.month,
		filter,
		rows: visible,
		amount: filter === 'all' ? total : subtotal,
	});

	async function close(rows: ClientMonthRow[], reason: string) {
		const pending = new Map(visible.filter((row) => !row.closed).map((row) => [row.partyId, row]));
		if (
			!workspace.session.can('spitex.release') ||
			rows.some((row) => pending.get(row.partyId)?.needsReason !== row.needsReason)
		)
			throw new Error(workspace.t('ui.ws.care.selection_changed'));
		await model.closeAll(rows, reason);
	}

	onMount(() => model.resource.connect());
</script>

<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
	<div class="flex items-center gap-1">
		<Button
			variant="ghost"
			size="icon"
			class="touch-target"
			aria-label={workspace.t('ui.ws.care.month_prev')}
			onclick={() => model.shift(-1)}
		>
			<ChevronLeft class="size-4" />
		</Button>
		<h2
			class="min-w-36 max-md:min-w-0 max-md:wrap-anywhere text-center text-base font-semibold capitalize"
			aria-live="polite"
		>
			{monthLabel}
		</h2>
		<Button
			variant="ghost"
			size="icon"
			class="touch-target"
			aria-label={workspace.t('ui.ws.care.month_next')}
			onclick={() => model.shift(1)}
		>
			<ChevronRight class="size-4" />
		</Button>
	</div>
	{#if model.rows.length}
		<div class="flex min-w-0 flex-wrap items-center gap-2 max-sm:[&_[role=radio]]:px-3">
			<ToggleChoice
				choice={{
					id: uid + '-close',
					label: workspace.t('ui.ws.care.close_filter'),
					look: 'segmented',
					quiet: true,
					options: [
						{ value: 'all', label: workspace.t('ui.ws.care.all_clients') },
						{ value: 'open', label: workspace.t('ui.ws.care.status_open') },
						{ value: 'closed', label: workspace.t('ui.ws.care.status_closed') },
					],
				}}
				value={filter}
				onchange={(value) => {
					if (value === 'open' || value === 'closed' || value === 'all') filter = value;
				}}
			/>
			{#if canExportMonth(workspace, report)}
				<Button
					variant="outline"
					size="sm"
					class="size-9 p-0 sm:w-auto sm:px-3 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
					aria-label={workspace.t('ui.ws.care.export_label')}
					title={workspace.t('ui.ws.care.export_label')}
					onclick={() => workspace.run(async () => exportMonth(workspace, report))}
				>
					<FileSpreadsheet class="size-4" aria-hidden="true" />
					<span class="hidden sm:inline">{workspace.t('ui.ws.care.export_format')}</span>
				</Button>
			{/if}
		</div>
	{/if}
</div>

{#snippet figures()}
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
{/snippet}

<AsyncView resource={model.resource} skeleton="list">
	{#if mayReviewReports(workspace.session.can('spitex.read'), workspace.sync)}
		{#key model.month}
			<MissingReports {model} filter={model.rows.length ? filter : 'all'} {monthLabel} />
			<MissingServices {model} filter={model.rows.length ? filter : 'all'} {monthLabel} />
		{/key}
	{/if}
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
		{#if filter === 'all'}
			{@render figures()}
		{/if}
		{#key filter}
			<details class="bg-card mb-3 rounded-xl border px-3 text-sm">
				<summary
					class="cursor-pointer rounded-md py-2.5 font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
				>
					{#if filter === 'all'}{workspace.t('ui.ws.care.categories_summary')}
					{:else}{workspace.t('ui.ws.care.whole_month', { amount: workspace.i18n.money(total) })}{/if}
				</summary>
				{#if filter !== 'all'}
					{@render figures()}
					<p class="mb-2 text-xs font-medium">{workspace.t('ui.ws.care.categories_summary')}</p>
				{/if}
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
		{/key}
		<div role="status">
			{#if filter !== 'all'}
				{#if visible.length}
					<p class="mb-2 text-sm font-medium tabular-nums">
						{workspace.t('ui.ws.care.filtered_total', {
							count: visible.length,
							total: model.rows.length,
							amount: workspace.i18n.money(subtotal),
						})}
					</p>
				{:else}
					<p class="text-muted-foreground py-4 text-sm">
						{workspace.t(filter === 'open' ? 'ui.ws.care.none_open' : 'ui.ws.care.none_closed')}
					</p>
				{/if}
			{/if}
		</div>
		{#if visible.length}
			{#key model.month + filter}
				<CareMonthTable
					rows={visible}
					actions={{
						canClose: workspace.session.can('spitex.release'),
						close: (rows) => (closing = rows),
						reopen: (row) => model.reopen(row),
					}}
				/>
			{/key}
		{/if}
	{/if}
</AsyncView>

<CareMonthClose bind:request={closing} month={monthLabel} onclose={close} />
