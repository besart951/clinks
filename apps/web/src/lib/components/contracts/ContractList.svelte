<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { href } from '#lib/navigation';
	import type { ContractFilters } from '#lib/data/contracts/repositories';
	import type { Recipient } from '#lib/features/contracts/issue.svelte';
	import { ContractListModel } from '#lib/features/contracts/list.svelte';
	import { canAccessContracts, statusLabel, scopeLabel } from '#lib/features/contracts/access';
	import { Resource } from '#lib/state/resource.svelte';
	import AsyncView from '../common/AsyncView.svelte';
	import ContractPdfPreview from './ContractPdfPreview.svelte';
	import RecordDetails from './RecordDetails.svelte';
	import IssueWizard from './IssueWizard.svelte';
	let { filters, recipient }: { filters: ContractFilters; recipient?: Recipient } = $props();
	const ws = useWorkspace(),
		model = untrack(() => new ContractListModel(ws, filters));
	let creating = $state(false),
		expanded = $state(''),
		kioskUrl = $state('');
	const detail = new Resource(ws.db, [], () => ws.contractsRepo.get(expanded));
	const writable = $derived(filters.scope && canAccessContracts(ws.session, filters.scope, 'write'));
	onMount(() => model.connect());
	$effect(() => {
		if (model.retryOnUpload && ws.sync?.pendingWrites === 0) {
			model.retryOnUpload = false;
			untrack(() => void model.list.reload(true));
		}
	});
	function expand(id: string) {
		expanded = id;
		if (id) void detail.reload();
	}
	function reload() {
		void model.list.reload(true);
		if (expanded) void detail.reload();
	}
	async function issued(result: { id: string; links: { url: string }[] }, kiosk: boolean) {
		creating = false;
		await model.list.reload(true);
		expand(result.id);
		kioskUrl = kiosk ? (result.links[0]?.url ?? '') : '';
	}
</script>

<div class="grid min-w-0 gap-3">
	{#if writable && recipient}<div class="flex flex-wrap items-center gap-2">
			<Button
				class="min-h-11"
				variant="outline"
				disabled={model.list.status !== 'ready'}
				onclick={() => (creating = true)}
			>
				{ws.t('ui.ws.contract.new')}
			</Button>
			<a
				class="inline-flex min-h-11 items-center px-2 text-sm underline"
				href={href('/contracts?tab=templates&scope=' + filters.scope)}
			>
				{ws.t('ui.ws.contract.manage')}
			</a>
		</div>{/if}
	{#if kioskUrl}<a
			class="inline-flex min-h-11 items-center underline"
			href={kioskUrl}
			target="_blank"
			rel="noopener noreferrer"
		>
			{ws.t('ui.ws.contract.open_kiosk')}
		</a>{/if}
	<AsyncView resource={model.list}>
		{#snippet children(rows)}
			<ul class="divide-y">
				{#each rows as row (row.id)}<li class="grid min-w-0 gap-2 py-2">
						<div class="flex min-w-0 flex-wrap items-center justify-between gap-2">
							<button
								type="button"
								class="grid min-h-11 min-w-0 flex-1 content-center text-start text-sm"
								aria-expanded={expanded === row.id}
								onclick={() => expand(expanded === row.id ? '' : row.id)}
							>
								<strong class="[overflow-wrap:anywhere]">{row.title}</strong><span class="text-muted-foreground">
									{ws.t(scopeLabel(row.scope))} · {ws.t(statusLabel(row.status))} · {ws.i18n.dateTime(
										row.completedAt ?? row.createdAt,
									)}
								</span>
							</button>
							{#if row.status === 'signed'}<ContractPdfPreview
									title={row.title}
									load={() => ws.contractsRepo.pdf(row.id)}
								/>
								<Button
									class="min-h-11"
									variant="outline"
									onclick={() =>
										ws.run(async () => ws.platform.files.save(await ws.contractsRepo.pdf(row.id), row.id + '.pdf'))}
								>
									{ws.t('ui.ws.contract.download')}
								</Button>{/if}
						</div>
						{#if expanded === row.id}<AsyncView resource={detail}>
								{#snippet children(record)}{#key record.id}<RecordDetails {record} {reload} />{/key}{/snippet}
							</AsyncView>{/if}
					</li>{:else}<li class="py-2 text-sm text-muted-foreground">
						{ws.t(recipient ? 'ui.ws.contract.empty' : 'ui.ws.contract.area_empty')}
					</li>{/each}
			</ul>
		{/snippet}
	</AsyncView>
	{#if creating && filters.scope && recipient}<IssueWizard
			scope={filters.scope}
			{recipient}
			close={() => (creating = false)}
			{issued}
		/>{/if}
</div>
