<script lang="ts">
	import CalendarClock from '@lucide/svelte/icons/calendar-clock';
	import Users from '@lucide/svelte/icons/users';

	import PersonAvatar from '#lib/components/common/PersonAvatar.svelte';
	import ResponsiveTable from '#lib/components/common/ResponsiveTable.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import type { Insights } from '#lib/features/insights/insights.svelte';
	import { formatMinutes } from '#lib/features/time/time-format';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** The two lists of the overview: utilization per person (approvers) and the overdue invoices. */
	let { model }: { model: Insights } = $props();
	const workspace = useWorkspace();
	const team = $derived(model.report.utilization);
	const late = $derived(model.report.overdue);
	type Member = Insights['report']['utilization'][number];
	type Overdue = Insights['report']['overdue'][number];
	/** Below this share of care time a person is marked. */
	const low = 0.75;
</script>

{#snippet person(row: Member)}
	<span class="flex items-center gap-2 font-medium wrap-anywhere">
		<PersonAvatar person={row.person} size="sm" />{row.person.name}
	</span>
{/snippet}

{#snippet ratio(row: Member)}
	{#if row.ratio === null}
		<span class="text-muted-foreground">{workspace.t('ui.ws.insights.no_time')}</span>
	{:else}
		<span class="inline-flex w-36 max-w-full items-center gap-2 align-middle">
			<span class="bg-muted h-2 flex-1 overflow-hidden rounded-full" aria-hidden="true">
				<span
					class="block h-full rounded-full {row.ratio < low ? 'bg-amber-600' : 'bg-foreground'}"
					style:width="{Math.min(100, row.ratio * 100)}%"
				></span>
			</span>
			<span class="min-w-12 text-end font-medium tabular-nums">
				{workspace.i18n.percent(Math.round(row.ratio * 100) * 100)}
			</span>
		</span>
	{/if}
{/snippet}
{#snippet care(row: Member)}{formatMinutes(row.care)}{/snippet}
{#snippet worked(row: Member)}{formatMinutes(row.worked)}{/snippet}

{#snippet invoice(row: Overdue)}
	<a
		class="touch-target inline-flex min-h-7 items-center font-medium tabular-nums underline-offset-4 hover:underline focus-visible:underline"
		href={href(`/finance/invoices/${row.invoice.id}`)}
	>
		{row.invoice.number}
	</a>
{/snippet}
{#snippet party(row: Overdue)}<span class="wrap-anywhere">{row.name}</span>{/snippet}
{#snippet days(row: Overdue)}{row.days === 1
		? workspace.t('ui.ws.insights.single_day')
		: workspace.t('ui.ws.insights.days', { count: row.days })}{/snippet}
{#snippet balance(row: Overdue)}<span class="font-medium">{workspace.i18n.money(row.balance)}</span>{/snippet}
{#snippet level(row: Overdue)}
	{#if row.invoice.reminderLevel > 0}
		<StatusBadge
			tone={row.invoice.reminderLevel > 1 ? 'danger' : 'warning'}
			label={workspace.t('ui.ws.insights.level', { level: row.invoice.reminderLevel })}
		/>
	{:else}
		<span class="text-muted-foreground">{workspace.t('ui.ws.insights.no_reminder')}</span>
	{/if}
{/snippet}

{#if model.access.team}
	<section class="grid min-w-0 grid-cols-1 gap-3">
		<div class="flex flex-wrap items-baseline gap-x-3">
			<h2 id="insights-team" class="flex items-center gap-2 text-sm font-semibold">
				<Users aria-hidden="true" class="size-4 shrink-0" />{workspace.t('ui.ws.insights.utilization_title')}
			</h2>
			<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.insights.utilization_hint')}</p>
		</div>
		{#if team.length}
			<ResponsiveTable
				rows={team}
				definition={{
					key: (row) => row.userId,
					label: workspace.t('ui.ws.insights.utilization_title'),
					columns: [
						{ id: 'person', label: workspace.t('ui.ws.insights.col_person'), cell: person, kind: 'primary' },
						{ id: 'ratio', label: workspace.t('ui.ws.insights.col_ratio'), cell: ratio },
						{ id: 'care', label: workspace.t('ui.ws.insights.col_care'), cell: care, align: 'end' },
						{ id: 'worked', label: workspace.t('ui.ws.insights.col_worked'), cell: worked, align: 'end' },
					],
				}}
			/>
		{:else}<p class="text-muted-foreground text-sm">{workspace.t('ui.ws.insights.utilization_empty')}</p>{/if}
	</section>
{/if}

{#if model.access.finance && !model.detail}
	<section class="grid min-w-0 grid-cols-1 gap-3">
		<h2 id="insights-overdue" class="flex items-center gap-2 text-sm font-semibold">
			<CalendarClock aria-hidden="true" class="size-4 shrink-0" />{workspace.t('ui.ws.insights.overdue_title')}
		</h2>
		{#if late.length}
			<ResponsiveTable
				rows={late.slice(0, 10)}
				definition={{
					key: (row) => row.invoice.id,
					label: workspace.t('ui.ws.insights.overdue_title'),
					columns: [
						{ id: 'invoice', label: workspace.t('ui.ws.insights.col_invoice'), cell: invoice, kind: 'primary' },
						{ id: 'party', label: workspace.t('ui.ws.insights.col_party'), cell: party },
						{ id: 'days', label: workspace.t('ui.ws.insights.col_days'), cell: days, align: 'end' },
						{ id: 'amount', label: workspace.t('ui.ws.invoice.amount'), cell: balance, align: 'end' },
						{ id: 'level', label: workspace.t('ui.ws.insights.col_level'), cell: level },
					],
				}}
			/>
		{:else}<p class="text-muted-foreground text-sm">{workspace.t('ui.ws.insights.overdue_empty')}</p>{/if}
	</section>
{/if}
