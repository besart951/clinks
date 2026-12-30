<script lang="ts">
	import { untrack } from 'svelte';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Users from '@lucide/svelte/icons/users';
	import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
	import SearchInput from '#lib/components/common/SearchInput.svelte';
	import type { Insights } from '#lib/features/insights/insights.svelte';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { model }: { model: Insights } = $props();
	const workspace = useWorkspace();
	let expanded = $state(untrack(() => model.detail === 'revenue'));
	let query = $state('');
	const groups = $derived(expanded ? model.report.clientRevenue : []);
	const term = $derived(query.trim().toLowerCase());
	const results = $derived(
		!term
			? groups
			: groups.filter(
					(row) =>
						row.name.toLowerCase().includes(term) ||
						row.documents.some((doc) => doc.number.toLowerCase().includes(term)),
				),
	);
	function countLabel(count: number) {
		return count === 1 ? workspace.t('ui.ws.insights.document') : workspace.t('ui.ws.insights.documents', { count });
	}
</script>

{#snippet line(label: string, detail: string, amount: number, summary: boolean)}
	<span class="grid min-w-0 items-center gap-x-2 @[32rem]:grid-cols-[minmax(0,1fr)_8rem]">
		<span class="font-medium wrap-anywhere">{label}</span>
		<span class="text-muted-foreground text-xs tabular-nums">{detail}</span>
	</span>
	<span class="tabular-nums @[18rem]:text-end @[32rem]:min-w-36" class:font-semibold={summary}>
		{workspace.i18n.money(amount)}
	</span>
	{#if summary}<ChevronDown
			aria-hidden="true"
			class="text-muted-foreground size-4 @max-[18rem]:col-start-2 @max-[18rem]:row-start-1 @max-[18rem]:row-span-2 group-open/client:rotate-180"
		/>
	{:else}<ArrowUpRight
			aria-hidden="true"
			class="text-muted-foreground size-4 @max-[18rem]:col-start-2 @max-[18rem]:row-start-1 @max-[18rem]:row-span-2"
		/>{/if}
{/snippet}

<details class="group/list bg-card text-card-foreground min-w-0 rounded-xl border" bind:open={expanded}>
	<summary
		class="hover:bg-accent/50 flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
	>
		<Users aria-hidden="true" class="text-muted-foreground size-4 shrink-0" />
		<span class="flex-1 wrap-anywhere">{workspace.t('ui.ws.insights.clients')}</span>
		<ChevronDown aria-hidden="true" class="text-muted-foreground size-4 shrink-0 group-open/list:rotate-180" />
	</summary>
	{#if expanded}
		<div class="@container border-t px-3 pb-1">
			{#if groups.length}
				<SearchInput bind:value={query} label={workspace.t('ui.ws.insights.client_query')} class="my-3 max-w-sm" />
			{/if}
			{#if results.length}
				<ul class="divide-y text-sm">
					{#each results as row (row.partyId)}
						<li>
							<details class="group/client">
								<summary
									class="hover:bg-accent grid min-h-11 cursor-pointer list-none grid-cols-[minmax(0,1fr)_1rem] @[18rem]:grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-2 rounded-md px-1 py-2"
								>
									{@render line(row.name, countLabel(row.documents.length), row.amount, true)}
								</summary>
								<div class="ms-1 mb-2 border-s ps-2">
									{#if row.partyId === null}<p class="text-muted-foreground px-2 py-1 text-xs">
											{workspace.t('ui.ws.insights.unassigned_hint')}
										</p>{/if}
									<ul aria-label={row.name}>
										{#each row.documents as doc (doc.id)}
											<li>
												<a
													class="hover:bg-accent grid min-h-11 grid-cols-[minmax(0,1fr)_1rem] @[18rem]:grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-2 rounded-md px-1 py-1.5 text-[13px]"
													href={href(`/finance/invoices/${doc.id}`)}
												>
													{@render line(
														workspace.t(
															doc.kind === 'credit_note' ? 'ui.ws.invoice.credit_note' : 'ui.ws.invoice.invoice',
														) +
															' ' +
															doc.number,
														workspace.i18n.date(doc.issueDate),
														doc.amount,
														false,
													)}
												</a>
											</li>
										{/each}
									</ul>
								</div>
							</details>
						</li>
					{/each}
				</ul>
			{:else}
				<p role="status" class="text-muted-foreground px-1 py-3 text-sm">
					{workspace.t(groups.length ? 'ui.ws.insights.no_matching' : 'ui.ws.insights.no_documents')}
				</p>
			{/if}
		</div>
	{/if}
</details>
