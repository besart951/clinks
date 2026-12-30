<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import Count from '@clinks/ui/kit/Count.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import { klvCategoryLabels } from '#lib/features/care/care-data';
	import { type CareMonths } from '#lib/features/care/care-months.svelte';
	import { VisitReports, type ReportEntry } from '#lib/features/care/visit-reports.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import VisitReportSheet from './VisitReportSheet.svelte';

	let { model, monthLabel, filter }: { model: CareMonths; monthLabel: string; filter: 'all' | 'closed' | 'open' } =
		$props();
	const workspace = useWorkspace();
	const reports = untrack(() => new VisitReports(workspace, model));
	onMount(() => reports.source.connect());
	const canWrite = $derived(workspace.session.can('spitex.write'));
	const rows = $derived(reports.rows.filter((row) => filter === 'all' || row.closed === (filter === 'closed')));
	const stamp = $derived(
		new Intl.DateTimeFormat(workspace.i18n.locale, {
			timeZone: reports.timeZone,
			day: 'numeric',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit',
		}),
	);
	let selected = $state.raw<ReportEntry | null>(null);
	let trigger: HTMLElement;
	let summary: HTMLElement;
	// The original button may still exist briefly while the local note subscription refreshes.
	function returnFocus(saved: boolean) {
		(!saved && trigger?.isConnected ? trigger : summary)?.focus();
	}
</script>

<AsyncView resource={reports.source} skeleton="list">
	<details class="bg-card mb-3 rounded-xl border px-3 text-sm">
		<summary
			bind:this={summary}
			class="cursor-pointer rounded-md py-2.5 font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
		>
			{workspace.t('ui.ws.care.missing_reports')}
			<Count value={rows.length} tone={rows.length ? 'warning' : 'muted'} />
		</summary>
		{#if rows.length}
			<ul class="@container divide-y border-t" aria-label={monthLabel}>
				{#each rows as row (row.visit.id)}
					{@const person =
						row.assignee ?? workspace.t(row.visit.assigneeId ? 'ui.ws.reserve.inactive' : 'ui.ws.care.no_assignee')}
					<li
						class="grid grid-cols-1 items-center justify-items-start gap-x-3 gap-y-1 py-3 @md:grid-cols-[minmax(0,1fr)_auto]"
					>
						<div class="min-w-0 [overflow-wrap:anywhere]">
							<p class="font-medium">{row.client}</p>
							<p class="text-muted-foreground text-xs">
								<time datetime={row.visit.start}>{stamp.format(new Date(row.visit.start))}</time>
								· {workspace.t(klvCategoryLabels[row.category])}
							</p>
							<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.care.report_assignee', { name: person })}</p>
							{#if row.unclear}<p class="mt-1 text-xs font-medium">{workspace.t('ui.ws.care.unclear_report')}</p>{/if}
						</div>
						<Button
							variant="outline"
							size="sm"
							class="max-sm:min-h-12"
							onclick={(event) => {
								trigger = event.currentTarget;
								selected = row;
							}}
						>
							{workspace.t(canWrite ? 'ui.ws.care.add_report' : 'ui.ws.care.view_visit')}
							<span class="sr-only">{row.client} · {stamp.format(new Date(row.visit.start))}</span>
						</Button>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="text-muted-foreground pb-3">{workspace.t('ui.ws.care.no_missing_reports')}</p>
		{/if}
	</details>
</AsyncView>

{#if selected && reports.source.data && selected.visit.tenantId === workspace.session.tenantId}
	<VisitReportSheet {reports} entry={selected} close={() => (selected = null)} {returnFocus} />
{/if}
