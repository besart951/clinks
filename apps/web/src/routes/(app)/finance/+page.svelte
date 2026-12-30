<script lang="ts">
	import StatGroup from '#lib/components/common/StatGroup.svelte';
	import StatTile from '#lib/components/common/StatTile.svelte';
	import { onMount } from 'svelte';
	import { beforeNavigate, afterNavigate } from '$app/navigation';
	import SortHeader from '#lib/components/common/SortHeader.svelte';
	import { leaveInvoices, resumeInvoices } from '#lib/features/finance/invoice-return';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import Plus from '@lucide/svelte/icons/plus';
	import ReceiptText from '@lucide/svelte/icons/receipt-text';
	import X from '@lucide/svelte/icons/x';
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import { Button } from '@clinks/ui/components/ui/button';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import AccessLabel from '#lib/components/common/AccessLabel.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import { invoiceTone } from '#lib/components/common/tones';
	import ModuleGate from '#lib/components/common/ModuleGate.svelte';
	import FinanceNav from '#lib/components/finance/FinanceNav.svelte';
	import {
		InvoiceListModel,
		invoiceSorts,
		lateFilter,
		reminderDueFilter,
		type InvoiceListRow,
	} from '#lib/features/finance/invoice-list.svelte';
	import FilterBar from '#lib/components/common/FilterBar.svelte';
	import FilterField from '#lib/components/common/FilterField.svelte';
	import ResponsiveTable from '#lib/components/common/ResponsiveTable.svelte';
	import { invoiceStatuses } from '@clinks/domain/invoices';
	import { href, navigate, routeQuery } from '#lib/navigation';
	import { page } from '$app/state';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new InvoiceListModel(workspace);
	let filters: HTMLDivElement;
	function openInvoice(row: InvoiceListRow, event?: MouseEvent) {
		if (event) {
			event.stopPropagation();
			if (
				event.defaultPrevented ||
				event.button !== 0 ||
				event.ctrlKey ||
				event.metaKey ||
				event.altKey ||
				event.shiftKey
			)
				return;
			event.preventDefault();
		}
		void navigate(`/finance/invoices/${row.invoice.id}`);
	}

	function returnToFilters() {
		filters.scrollIntoView({ block: 'center' });
		filters.querySelector<HTMLInputElement>('input[type=search]')?.focus({ preventScroll: true });
	}
	// A link such as the start page's «Überfällige Rechnungen» opens the list filtered (`?status=late`).
	model.status = routeQuery(page.url).get('status') ?? '';
	beforeNavigate(({ to }) => leaveInvoices(workspace, model, to?.url));
	afterNavigate(({ from }) => {
		const saved = resumeInvoices(workspace, from?.url);
		if (saved) Object.assign(model, saved);
	});
	const orderOptions = $derived(
		invoiceSorts.map((value) => ({ value, label: workspace.t(`ui.ws.finance.order.${value}`) })),
	);
	const direction = $derived(model.descending ? 'descending' : 'ascending');
	onMount(() => model.day.connect());
	const statuses = $derived([
		{ value: '', label: workspace.t('ui.ws.finance.all_statuses') },
		{ value: reminderDueFilter, label: workspace.t('ui.ws.finance.reminder_due') },
		{ value: lateFilter, label: workspace.t('ui.ws.finance.late') },
		...invoiceStatuses.map((status) => ({
			value: status,
			label: workspace.t(`ui.ws.invoice.status.${status}`),
		})),
	]);
	const activeStatus = $derived(statuses.find((option) => option.value === model.status));
	const canWrite = $derived(workspace.session.can('finance.write'));
	onMount(() => {
		const stop = model.resource.connect();
		const stopShortcut = workspace.shortcuts.registerNewAction(
			() => canWrite && void navigate('/finance/invoices/new'),
		);
		return () => {
			stop();
			stopShortcut();
		};
	});
</script>

{#snippet numberHeader()}
	<span class="[&>button]:min-h-9">
		<SortHeader
			label={workspace.t('ui.ws.finance.number')}
			active={!model.byDelay}
			descending={model.descending}
			onsort={() => model.toggleNumber()}
		/>
	</span>
{/snippet}
{#snippet delayHeader()}
	<span class="[&>button]:min-h-9">
		<SortHeader
			label={workspace.t('ui.ws.finance.due_delay')}
			active={model.byDelay}
			descending={model.descending}
			onsort={() => model.toggleDelay()}
		/>
	</span>
{/snippet}
{#snippet numberCell(row: InvoiceListRow)}
	{@const outstanding =
		row.invoice.kind !== 'credit_note' &&
		row.totals.balance > 0 &&
		row.status !== 'draft' &&
		row.status !== 'cancelled'}
	<div class="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
		<a
			class="min-h-6 font-medium hover:underline"
			href={href(`/finance/invoices/${row.invoice.id}`)}
			onclick={(event) => openInvoice(row, event)}
		>
			{#if row.contact?.name}<span class="block [overflow-wrap:anywhere] @[40rem]:hidden">{row.contact.name}</span>{/if}
			<span class="@max-[40rem]:text-muted-foreground @max-[40rem]:text-xs">
				{row.invoice.number || workspace.t('ui.ws.invoice.awaiting_number')}
			</span>
		</a>
		<div class="ms-auto grid gap-0.5 text-end tabular-nums @[40rem]:hidden">
			<span class="text-muted-foreground text-xs">
				{workspace.t(outstanding && row.status !== 'open' ? 'ui.ws.finance.balance' : 'ui.ws.invoice.amount')}
			</span>
			<strong class="text-sm font-semibold">
				{workspace.i18n.money(outstanding ? row.totals.balance : row.totals.gross)}
			</strong>
		</div>
	</div>
	{#if outstanding}
		<div class="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs @[40rem]:hidden">
			<span>
				<span class="text-muted-foreground">{workspace.t('ui.ws.finance.due_date')}</span>
				{@render dueCell(row)}
			</span>
			{#if row.totals.balance !== row.totals.gross}
				<span class="text-muted-foreground">
					{workspace.t('ui.ws.invoice.total')} · {workspace.i18n.money(row.totals.gross)}
				</span>
			{/if}
		</div>
	{/if}
{/snippet}
{#snippet contactCell(row: InvoiceListRow)}<span class="block max-w-48 [overflow-wrap:anywhere]">
		{row.contact?.name ?? '—'}
	</span>{/snippet}
{#snippet issuedCell(row: InvoiceListRow)}{workspace.i18n.date(row.invoice.issueDate)}{/snippet}
{#snippet dueCell(row: InvoiceListRow)}
	<time datetime={row.invoice.dueDate} class="whitespace-nowrap font-medium tabular-nums">
		{workspace.i18n.date(row.invoice.dueDate)}
	</time>
	{#if row.days > 0}<span
			class="text-destructive ms-1 inline-block text-xs font-medium whitespace-nowrap tabular-nums @[40rem]:ms-0 @[40rem]:block"
		>
			{row.days === 1
				? workspace.t('ui.ws.finance.day_late')
				: workspace.t('ui.ws.finance.days_late', { count: row.days })}
		</span>{/if}
{/snippet}
{#snippet amountCell(row: InvoiceListRow)}<span class="whitespace-nowrap font-semibold tabular-nums">
		{workspace.i18n.money(row.totals.gross)}
	</span>{/snippet}
{#snippet balanceCell(row: InvoiceListRow)}
	<span class="tabular-nums">
		{row.invoice.kind !== 'credit_note' &&
		row.totals.balance > 0 &&
		row.status !== 'draft' &&
		row.status !== 'cancelled'
			? workspace.i18n.money(row.totals.balance)
			: '—'}
	</span>
{/snippet}
{#snippet statusCell(row: InvoiceListRow)}
	{#if row.invoice.kind === 'credit_note'}<span class="me-1 text-xs">
			{workspace.t('ui.ws.invoice.credit_note')}
		</span>{/if}
	<StatusBadge tone={invoiceTone[row.status]} label={workspace.t(`ui.ws.invoice.status.${row.status}`)} />
	{#if row.reminderDue}<span class="ms-1 inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300">
			<BellRing class="size-3.5" aria-hidden="true" />{workspace.t('ui.ws.finance.reminder_due')}
		</span>{/if}
{/snippet}

<svelte:head><title>{workspace.t('ui.ws.module.finance')} · CLinks</title></svelte:head>

<ModuleGate module="finance" permission="finance.read">
	<PageHeader title={workspace.t('ui.ws.module.finance')}>
		{#snippet actions()}{#if canWrite}<Button href={href('/finance/invoices/new')} aria-keyshortcuts="N">
					<Plus class="size-4" />{workspace.t('ui.ws.command.new_invoice')}
				</Button>{:else}<AccessLabel access="view" />{/if}{/snippet}
	</PageHeader>
	<FinanceNav />
	<AsyncView resource={model.resource}>
		{@const summary = model.summary}
		<div class="invoice-figures">
			<StatGroup label={workspace.t('ui.ws.finance.key_figures')} max={3}>
				<StatTile
					stat={{ label: workspace.t('ui.ws.finance.open_receivables'), value: workspace.i18n.money(summary.open) }}
				/>
				<StatTile
					stat={{
						label: workspace.t('ui.ws.finance.overdue'),
						value: workspace.i18n.money(summary.overdue),
						tone: summary.overdue > 0 ? 'danger' : 'default',
					}}
				/>
				{#if summary.drafts > 0}
					<StatTile stat={{ label: workspace.t('ui.ws.finance.drafts'), value: String(summary.drafts) }} />
				{/if}
			</StatGroup>
		</div>
		{#if summary.reminders > 0 && model.status !== reminderDueFilter}
			<div
				class="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
				role="status"
			>
				<BellRing class="size-4 shrink-0" aria-hidden="true" />
				<p class="min-w-0 flex-1">
					{summary.reminders === 1
						? workspace.t('ui.ws.finance.reminders_due_one')
						: workspace.t('ui.ws.finance.reminders_due', { count: summary.reminders })}
				</p>
				<Button size="sm" variant="outline" onclick={() => (model.status = reminderDueFilter)}>
					{workspace.t('ui.ws.finance.show_reminders')}
				</Button>
			</div>
		{/if}
		<div bind:this={filters} class="@container">
			<FilterBar
				bind:search={model.search}
				searchLabel={workspace.t('ui.ws.finance.search')}
				reset={{ active: model.status ? 1 : 0, onreset: () => (model.status = '') }}
			>
				{#snippet filters()}
					<FilterField label={workspace.t('ui.ws.status')}>
						<Choice bind:value={model.status} field={{ label: workspace.t('ui.ws.status') }} options={statuses} />
					</FilterField>
				{/snippet}
				<div class="min-w-48 flex-1 @[40rem]:hidden">
					<Choice
						field={{ label: workspace.t('ui.ws.finance.order') }}
						value={model.sort}
						options={orderOptions}
						onchange={(value) => model.chooseSort(value)}
					/>
				</div>
				{#if model.status && activeStatus}
					<Button
						variant="secondary"
						size="sm"
						class="rounded-full"
						onclick={() => (model.status = '')}
						aria-label={workspace.t('ui.ws.filter.remove', { filter: activeStatus.label })}
					>
						{activeStatus.label}<X class="size-3.5" />
					</Button>
				{/if}
			</FilterBar>
		</div>
		{#if model.rows.length === 0}
			<EmptyState icon={ReceiptText} title={workspace.t('ui.ws.finance.no_invoices')} />
		{:else}
			<ResponsiveTable
				rows={model.rows}
				definition={{
					key: (row) => row.invoice.id,
					label: workspace.t('ui.ws.command.group_invoices'),
					columns: [
						{
							id: 'number',
							label: workspace.t('ui.ws.finance.number'),
							kind: 'primary',
							cell: numberCell,
							header: numberHeader,
							sort: model.byDelay ? undefined : direction,
						},
						{ id: 'contact', card: false, label: workspace.t('ui.ws.calendar.contact'), cell: contactCell },
						{ id: 'issued', card: false, label: workspace.t('ui.ws.finance.issue_date'), from: 'md', cell: issuedCell },
						{
							id: 'due',
							card: false,
							label: workspace.t('ui.ws.finance.due_delay'),
							from: 'md',
							cell: dueCell,
							header: delayHeader,
							sort: model.byDelay ? direction : undefined,
						},
						{ id: 'amount', card: false, label: workspace.t('ui.ws.invoice.amount'), align: 'end', cell: amountCell },
						{
							id: 'balance',
							card: false,
							label: workspace.t('ui.ws.finance.balance'),
							align: 'end',
							from: 'lg',
							cell: balanceCell,
						},
						{ id: 'status', label: workspace.t('ui.ws.status'), kind: 'warning', cell: statusCell },
					],
				}}
				onrowclick={(row) => openInvoice(row)}
			/>
		{/if}
		{#if model.rows.length >= 6}
			<div class="mt-3 flex flex-wrap items-center justify-center gap-2">
				{#if model.status && activeStatus}<span class="text-muted-foreground text-sm">{activeStatus.label}</span>{/if}
				<Button variant="outline" onclick={returnToFilters}>
					<ArrowUp class="size-4" />{workspace.t('ui.ws.finance.back_to_filters')}
				</Button>
			</div>
		{/if}
	</AsyncView>
</ModuleGate>

<style>
	@container (width < 21rem) {
		.invoice-figures :global(.stat-group dl) {
			grid-template-columns: minmax(0, 1fr);
			gap: 0.375rem;
		}
		.invoice-figures :global(.stat-group dl > div) {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			justify-content: space-between;
			padding-block: 0.375rem;
			gap: 0.25rem;
		}
		.invoice-figures :global(.stat-group dd) {
			font-size: 1rem;
		}
	}
</style>
