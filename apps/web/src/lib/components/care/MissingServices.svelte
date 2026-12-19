<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import Count from '@clinks/ui/kit/Count.svelte';
	import { tenantZone } from '#lib/state/tenant-day.svelte';
	import { klvCategoryLabels, type CareMonths } from '#lib/features/care/care-services.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import VisitSheet, { type VisitSheetTarget } from './VisitSheet.svelte';

	let { model, monthLabel, filter }: { model: CareMonths; monthLabel: string; filter: 'all' | 'open' | 'closed' } =
		$props();
	const workspace = useWorkspace();
	const canRecord = $derived(workspace.session.can('spitex.write'));
	const rows = $derived(model.missing.filter((row) => filter === 'all' || row.closed === (filter === 'closed')));
	const timeZone = $derived(tenantZone(workspace.session));
	const stamp = $derived(
		new Intl.DateTimeFormat(workspace.i18n.locale, {
			timeZone,
			day: 'numeric',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit',
		}),
	);
	let summary: HTMLElement;
	let trigger: HTMLElement;
	let open = $state(false);
	let target = $state.raw<VisitSheetTarget | null>(null);

	// Saving a line removes the result, but keep editing while the same visit and client remain accessible.
	const current = $derived.by(() => {
		const data = model.resource.data;
		const visit = target?.visit;
		if (!data || !visit || !canRecord || visit.tenantId !== workspace.session.tenantId) return false;
		return (
			data.parties.some((party) => party.id === visit.partyId && party.tenantId === visit.tenantId) &&
			data.visits.some((row) => row.id === visit.id && row.revision === visit.revision)
		);
	});

	function record(row: CareMonths['missing'][number], button: HTMLElement) {
		if (!canRecord || row.closed) return;
		trigger = button;
		target = { visit: row.visit, client: row.client, view: 'services', initialCategory: row.category, timeZone };
		open = true;
	}

	// A saved service removes its button. The summary stays available even after the last result.
	function returnFocus() {
		(trigger?.isConnected ? trigger : summary)?.focus();
	}
</script>

<details class="bg-card mb-3 rounded-xl border px-3 text-sm">
	<summary
		bind:this={summary}
		class="cursor-pointer rounded-md py-2.5 font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
	>
		{workspace.t('ui.ws.care.missing_services')}
		<Count value={rows.length} tone={rows.length ? 'warning' : 'muted'} />
	</summary>
	{#if rows.length}
		<ul class="@container divide-y border-t" aria-label={monthLabel}>
			{#each rows as row (row.visit.id)}
				<li
					class="grid grid-cols-1 items-center justify-items-start gap-x-3 gap-y-1 py-2.5 @md:grid-cols-[minmax(0,1fr)_auto]"
				>
					<div class="min-w-0">
						<p class="font-medium [overflow-wrap:anywhere]">{row.client}</p>
						<p class="text-muted-foreground text-xs">
							<time datetime={row.visit.start}>{stamp.format(new Date(row.visit.start))}</time>
							· {workspace.t(klvCategoryLabels[row.category])}
						</p>
					</div>
					{#if row.closed}
						<span class="text-muted-foreground text-xs">{workspace.t('ui.ws.care.status_closed')}</span>
					{:else if canRecord}
						<Button
							variant="outline"
							size="sm"
							class="max-sm:min-h-11"
							onclick={(event) => record(row, event.currentTarget)}
						>
							{workspace.t('ui.ws.care.record')}
							<span class="sr-only">{row.client} · {stamp.format(new Date(row.visit.start))}</span>
						</Button>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="text-muted-foreground pb-3">{workspace.t('ui.ws.care.no_missing_services')}</p>
	{/if}
</details>

{#if current}
	<VisitSheet bind:open {target} {returnFocus} />
{/if}
