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
	import EmptyState from '../common/EmptyState.svelte';
	import Download from '@lucide/svelte/icons/download';
	import FileSignature from '@lucide/svelte/icons/file-signature';
	import ContractPdfPreview from './ContractPdfPreview.svelte';
	import RecordDetails from './RecordDetails.svelte';
	import IssueWizard from './IssueWizard.svelte';
	let { filters, recipient }: { filters: ContractFilters; recipient?: Recipient } = $props();
	const workspace = useWorkspace(),
		model = untrack(() => new ContractListModel(workspace, filters));
	let pending = $state<string[]>([]),
		creating = $state(false),
		expanded = $state(''),
		kioskUrl = $state('');
	const detail = new Resource(workspace.changes, [], () => workspace.contractsRepo.get(expanded));
	const writable = $derived(filters.scope && canAccessContracts(workspace.session, filters.scope, 'write'));
	onMount(() => model.connect());
	$effect(() => {
		if (model.retryOnUpload && workspace.sync?.pendingWrites === 0) {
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
	async function issued(result: { id: string; links: { url: string }[] }, kiosk: boolean, remaining: string[]) {
		pending = remaining;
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
				onclick={() => {
					pending = [];
					creating = true;
				}}
			>
				{workspace.t('ui.ws.contract.new')}
			</Button>
			{#if pending.length}<Button variant="outline" class="min-h-11" onclick={() => (creating = true)}>
					{workspace.t('ui.ws.contract.package_next')} ({pending.length})
				</Button>{/if}
			<a
				class="inline-flex min-h-11 items-center px-2 text-sm underline"
				href={href('/contracts?tab=templates&scope=' + filters.scope)}
			>
				{workspace.t('ui.ws.contract.manage')}
			</a>
		</div>{/if}
	{#if kioskUrl}<a
			class="inline-flex min-h-11 items-center underline"
			href={kioskUrl}
			target="_blank"
			rel="noopener noreferrer"
		>
			{workspace.t('ui.ws.contract.open_kiosk')}
		</a>{/if}
	<AsyncView resource={model.list}>
		{#snippet children(rows)}
			<ul class="@container/contract-list divide-y">
				{#each rows as row (row.id)}<li class="grid min-w-0 gap-2 py-2">
						<div class="grid min-w-0 items-center gap-2 @min-[42rem]/contract-list:grid-cols-[minmax(0,1fr)_auto]">
							<button
								type="button"
								class="grid min-h-11 min-w-0 content-center gap-0.5 text-start text-sm wrap-anywhere"
								aria-expanded={expanded === row.id}
								onclick={() => expand(expanded === row.id ? '' : row.id)}
							>
								<strong>{row.title}</strong><span class="text-muted-foreground">
									{workspace.t(scopeLabel(row.scope))} · {workspace.t(statusLabel(row.status))} · {workspace.i18n.dateTime(
										row.completedAt ?? row.createdAt,
									)}
								</span>
							</button>
							{#if row.status === 'signed'}
								<div class="flex min-w-0 flex-wrap items-stretch gap-2">
									<ContractPdfPreview title={row.title} load={() => workspace.contractsRepo.pdf(row.id)} />
									<Button
										class="h-auto min-h-9 max-w-full grow py-1.5 whitespace-normal wrap-anywhere pointer-coarse:min-h-11"
										size="sm"
										variant="outline"
										onclick={() =>
											workspace.run(async () =>
												workspace.platform.files.save(await workspace.contractsRepo.pdf(row.id), row.id + '.pdf'),
											)}
									>
										<Download aria-hidden="true" />{workspace.t('ui.ws.contract.download')}
									</Button>
								</div>
							{/if}
						</div>
						{#if expanded === row.id}<AsyncView resource={detail}>
								{#snippet children(record)}{#key record.id}<RecordDetails {record} {reload} />{/key}{/snippet}
							</AsyncView>{/if}
					</li>{:else}{#if recipient}<li class="py-2 text-sm text-muted-foreground">
							{workspace.t('ui.ws.contract.empty')}
						</li>{/if}{/each}
			</ul>
			{#if rows.length === 0 && filters.mine}
				<!-- One's own contracts on the profile: none, nothing to show; the profile hides the section. -->
				<div data-contracts-empty></div>
			{:else if rows.length === 0 && !recipient}
				<!-- A contract is issued in a person's file: the empty overview says so and leads there. Without any
				     contract yet, the overview hides its filters (`data-contracts-empty`, see the contracts page). -->
				<div data-contracts-empty={!filters.q && !filters.status && !filters.scope ? '' : undefined}></div>
				<EmptyState
					icon={FileSignature}
					title={workspace.t('ui.ws.contract.area_empty')}
					description={workspace.t('ui.ws.contract.empty_text')}
				>
					{#snippet action()}<Button href={href('/contacts')}>{workspace.t('ui.ws.contract.new')}</Button>{/snippet}
				</EmptyState>
			{/if}
		{/snippet}
	</AsyncView>
	{#if creating && filters.scope && recipient}<IssueWizard
			scope={filters.scope}
			recipient={{ ...recipient, pending }}
			close={() => (creating = false)}
			{issued}
		/>{/if}
</div>
