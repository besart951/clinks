<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Toggletip from '@clinks/ui/kit/Toggletip.svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Checkbox } from '@clinks/ui/components/ui/checkbox';
	import { klvCategories, type KlvCategory } from '@clinks/domain/care-services';
	import { careHours, klvCategoryLabels, type ClientMonthRow } from '#lib/features/care/care-services.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import RowActions from '#lib/components/common/RowActions.svelte';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	/**
	 * One row per client: visits, ordered and recorded hours, deviation, amount and the month's state. Open months are
	 * picked and closed together («Ausgewählte abschliessen»); the split per KLV category sits behind each «i». Below
	 * 44rem of its own width each client is a card with one line «Verordnet · Erfasst · Abweichung».
	 */
	let {
		rows,
		actions,
	}: {
		rows: ClientMonthRow[];
		actions: {
			canClose: boolean;
			close: (rows: ClientMonthRow[]) => void;
			reopen: (row: ClientMonthRow) => Promise<unknown>;
		};
	} = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const selected = new SvelteSet<string>();
	const open = $derived(rows.filter((row) => !row.closed));
	const picked = $derived(open.filter((row) => selected.has(row.partyId)));
	const all = $derived(open.length > 0 && picked.length === open.length);
	const sum = (minutes: Record<KlvCategory, number>) => klvCategories.reduce((total, key) => total + minutes[key], 0);
	const hours = (minutes: number) =>
		workspace.t('ui.ws.care.hours', { hours: careHours(workspace.i18n.locale, minutes) });

	function deviation(row: ClientMonthRow) {
		if (row.deviation === null) return workspace.t('ui.ws.care.no_order_short');
		const value = Math.round(row.deviation * 10_000);
		// A real minus, as the finance pages show negative amounts.
		return `${value > 0 ? '+' : value < 0 ? '− ' : ''}${workspace.i18n.percent(Math.abs(value))}`;
	}

	function toggle(row: ClientMonthRow, on: boolean) {
		if (on) selected.add(row.partyId);
		else selected.delete(row.partyId);
	}

	function toggleAll(on: boolean) {
		selected.clear();
		if (on) for (const row of open) selected.add(row.partyId);
	}

	function closePicked() {
		actions.close(picked);
		selected.clear();
	}
</script>

{#snippet split(row: ClientMonthRow, kind: 'ordered' | 'recorded')}
	{@const minutes = row[kind]}
	<span class="inline-flex items-center justify-end gap-0.5">
		{hours(sum(minutes))}
		{#if sum(minutes) > 0}<Toggletip
				label={workspace.t(kind === 'ordered' ? 'ui.ws.care.split_ordered' : 'ui.ws.care.split_recorded', {
					client: row.name,
				})}
			>
				<dl class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 text-left">
					{#each klvCategories.filter((key) => minutes[key] > 0) as key (key)}<dt>
							{workspace.t(klvCategoryLabels[key])}
						</dt>
						<dd class="text-right tabular-nums">{hours(minutes[key])}</dd>{/each}
				</dl>
			</Toggletip>{/if}
	</span>
{/snippet}

{#snippet gap(row: ClientMonthRow)}
	{#if row.uncoveredVisits > 0 && row.uncoveredVisits < row.visits}
		<span class="block text-xs font-medium text-amber-800 dark:text-amber-300">
			{workspace.t('ui.ws.care.missing_coverage', { count: row.uncoveredVisits, total: row.visits })}
		</span>
	{/if}
{/snippet}

{#snippet pick(row: ClientMonthRow)}
	<Checkbox
		class="pointer-coarse:size-5"
		checked={selected.has(row.partyId)}
		onCheckedChange={(on) => toggle(row, on === true)}
		aria-label={workspace.t('ui.ws.care.select', { client: row.name })}
	/>
{/snippet}

{#snippet state(row: ClientMonthRow)}
	{#if row.closed}
		<span class="text-muted-foreground inline-flex items-center gap-1.5 text-sm">
			<CircleCheck class="size-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />{workspace.t(
				'ui.ws.care.status_closed',
			)}
		</span>
		{#if actions.canClose}<RowActions
				label={workspace.t('ui.ws.care.actions_for', { client: row.name })}
				actions={[{ label: workspace.t('ui.ws.care.reopen'), icon: RotateCcw, onselect: () => actions.reopen(row) }]}
			/>{/if}
	{:else if row.needsReason}
		<StatusBadge tone="warning" label={workspace.t('ui.ws.care.needs_reason')} />
	{:else}
		<span class="text-muted-foreground text-sm">{workspace.t('ui.ws.care.status_open')}</span>
	{/if}
{/snippet}

<div class="@container grid gap-3">
	{#if actions.canClose && open.length > 0}
		<div class="flex flex-wrap items-center gap-x-4 gap-y-2">
			<label class="flex min-h-11 items-center gap-2 text-sm">
				<Checkbox
					class="pointer-coarse:size-5"
					checked={all}
					indeterminate={picked.length > 0 && !all}
					onCheckedChange={(on) => toggleAll(on === true)}
				/>
				{workspace.t('ui.ws.care.select_open', { count: open.length })}
			</label>
			<Button class="ms-auto" disabled={picked.length === 0} onclick={closePicked}>
				{picked.length > 0
					? workspace.t('ui.ws.care.close_selected_count', { count: picked.length })
					: workspace.t('ui.ws.care.close_selected')}
			</Button>
		</div>
	{/if}

	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div
		tabindex="0"
		role="region"
		aria-labelledby="{uid}-caption"
		class="bg-card hidden overflow-x-auto rounded-xl border @[44rem]:block"
	>
		<!-- Keep the status column in view beside an open sidebar. Preserve the outer gutters. -->
		<table
			class="w-full text-sm @max-[52rem]:[&_tr>:not(:first-child)]:ps-1.5 @max-[52rem]:[&_tr>:not(:last-child)]:pe-1.5"
		>
			<caption id="{uid}-caption" class="sr-only">{workspace.t('ui.ws.care.table_caption')}</caption>
			<thead class="text-muted-foreground border-b text-left text-xs">
				<tr>
					{#if actions.canClose}<th scope="col" class="w-10 ps-4 py-2.5">
							<span class="sr-only">{workspace.t('ui.ws.care.col_select')}</span>
						</th>{/if}
					<th scope="col" class="px-4 py-2.5 font-medium">{workspace.t('ui.ws.care.col_client')}</th>
					<th scope="col" class="px-3 py-2.5 text-right font-medium">{workspace.t('ui.ws.care.col_visits')}</th>
					<th scope="col" class="px-3 py-2.5 text-right font-medium">{workspace.t('ui.ws.care.col_ordered')}</th>
					<th scope="col" class="px-3 py-2.5 text-right font-medium">{workspace.t('ui.ws.care.col_recorded')}</th>
					<th scope="col" class="px-3 py-2.5 text-right font-medium">{workspace.t('ui.ws.care.col_deviation')}</th>
					<th scope="col" class="px-3 py-2.5 text-right font-medium">{workspace.t('ui.ws.care.col_amount')}</th>
					<th scope="col" class="px-4 py-2.5 text-right font-medium">{workspace.t('ui.ws.care.col_status')}</th>
				</tr>
			</thead>
			<tbody class="divide-y">
				{#each rows as row (row.partyId)}
					<tr class={selected.has(row.partyId) && !row.closed ? 'bg-primary/5' : ''}>
						{#if actions.canClose}<td class="ps-4 py-3">
								{#if !row.closed}{@render pick(row)}{/if}
							</td>{/if}
						<th scope="row" class="min-w-28 px-4 py-3 text-left font-medium wrap-anywhere">
							<a class="hover:underline" href={href(`/spitex/clients/${row.partyId}`)}>{row.name}</a>
							{@render gap(row)}
						</th>
						<td class="px-3 py-3 text-right tabular-nums">{row.visits}</td>
						<td class="px-3 py-3 text-right whitespace-nowrap tabular-nums">{@render split(row, 'ordered')}</td>
						<td class="px-3 py-3 text-right whitespace-nowrap tabular-nums">{@render split(row, 'recorded')}</td>
						<td
							class="px-3 py-3 text-right whitespace-nowrap tabular-nums {row.needsReason
								? 'font-medium text-amber-800 dark:text-amber-300'
								: ''}"
						>
							{deviation(row)}
						</td>
						<td class="px-3 py-3 text-right whitespace-nowrap tabular-nums">{workspace.i18n.money(row.amount)}</td>
						<td class="px-4 py-3">
							<div class="flex items-center justify-end gap-2">{@render state(row)}</div>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>

	<ul class="grid gap-2 @[44rem]:hidden" aria-label={workspace.t('ui.ws.care.table_caption')}>
		{#each rows as row (row.partyId)}
			<li
				class="bg-card flex items-start gap-3 rounded-xl border p-3 {selected.has(row.partyId) && !row.closed
					? 'border-primary/40 bg-primary/5'
					: ''}"
			>
				{#if actions.canClose && !row.closed}<div class="grid min-h-6 place-items-center pt-0.5">
						{@render pick(row)}
					</div>{/if}
				<div class="grid min-w-0 flex-1 gap-1">
					<div class="flex items-baseline justify-between gap-2">
						<a
							class="font-medium [overflow-wrap:anywhere] hover:underline"
							href={href(`/spitex/clients/${row.partyId}`)}
						>
							{row.name}
						</a>
						<span class="shrink-0 text-sm tabular-nums">{workspace.i18n.money(row.amount)}</span>
					</div>
					{@render gap(row)}
					<p class="text-muted-foreground text-sm tabular-nums">
						{workspace.t('ui.ws.care.card_line', {
							ordered: hours(sum(row.ordered)),
							recorded: hours(sum(row.recorded)),
						})}
						·
						<span class="whitespace-nowrap {row.needsReason ? 'font-medium text-amber-800 dark:text-amber-300' : ''}">
							{deviation(row)}
						</span>
					</p>
					<div class="flex min-h-8 items-center gap-2">{@render state(row)}</div>
				</div>
			</li>
		{/each}
	</ul>
</div>
