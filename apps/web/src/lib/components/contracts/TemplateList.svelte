<script lang="ts">
	import { onMount } from 'svelte';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import * as Table from '@clinks/ui/components/ui/table';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { Resource } from '#lib/state/resource.svelte';
	import { canAccessContracts, contractAreas, scopeLabel } from '#lib/features/contracts/access';
	import type { ContractScope } from '@clinks/domain/contracts';
	import AsyncView from '../common/AsyncView.svelte';
	import ConfirmDialog, { type ConfirmRequest } from '../common/ConfirmDialog.svelte';
	import NewTemplateDialog from './NewTemplateDialog.svelte';
	import type { StudioStart } from './TemplateStudio.svelte';

	/** The templates as a table: open one by its name, the rest in the row's menu; «Neue Vorlage» asks how to start. */
	let {
		scope,
		q,
		creating = $bindable(false),
		edit,
		start,
	}: {
		scope?: ContractScope;
		q: string;
		creating: boolean;
		edit: (id: string, duplicate?: boolean) => void;
		start: (how: StudioStart) => void;
	} = $props();
	const ws = useWorkspace();
	const list = new Resource(ws.db, [], () => ws.contractTemplatesRepo.list(scope));
	const writable = $derived(contractAreas(ws.session, 'write').length > 0);
	let busy = $state(false),
		confirm = $state<ConfirmRequest | null>(null);
	onMount(() => list.connect());
	const shown = $derived(
		(list.data ?? []).filter((t) => !q || t.title.toLocaleLowerCase('de').includes(q.toLocaleLowerCase('de'))),
	);
	async function seed() {
		if (busy) return;
		busy = true;
		try {
			await ws.run(() => ws.contractTemplatesRepo.seed());
			await list.reload();
		} finally {
			busy = false;
		}
	}
	function archive(id: string, title: string) {
		confirm = {
			title: ws.t('ui.ws.contract.retire'),
			description: ws.t('ui.ws.contract.retire_help', { title }),
			confirmLabel: ws.t('ui.ws.contract.retire'),
			destructive: true,
			onConfirm: async () => {
				await ws.run(() => ws.contractTemplatesRepo.archive(id));
				await list.reload();
			},
		};
	}
</script>

<AsyncView resource={list}>
	{#snippet children(rows)}
		{#if rows.length === 0}
			<div class="grid justify-items-start gap-3 rounded-lg border border-dashed p-6">
				<p class="text-sm text-muted-foreground">{ws.t('ui.ws.contract.templates_empty')}</p>
				{#if writable}<Button variant="outline" disabled={busy} onclick={seed}>
						{ws.t('ui.ws.contract.seed')}
					</Button>{/if}
			</div>
		{:else}
			<div class="overflow-x-auto rounded-lg border bg-card">
				<Table.Root>
					<Table.Header>
						<Table.Row>
							<Table.Head>{ws.t('ui.ws.contract.name')}</Table.Head>
							<Table.Head>{ws.t('ui.ws.contract.scope')}</Table.Head>
							<Table.Head class="hidden sm:table-cell">{ws.t('ui.ws.contract.format_kind')}</Table.Head>
							<Table.Head class="hidden md:table-cell">{ws.t('ui.ws.contract.version_head')}</Table.Head>
							<Table.Head class="w-12"><span class="sr-only">{ws.t('ui.ws.more_actions')}</span></Table.Head>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each shown as t (t.id)}{@const editable = canAccessContracts(ws.session, t.scope, 'write')}
							<Table.Row class="group">
								<Table.Cell class="font-medium [overflow-wrap:anywhere]">
									{#if editable}<button
											type="button"
											class="min-h-9 text-left hover:underline"
											onclick={() => edit(t.id)}
										>
											{t.title}
										</button>{:else}{t.title}{/if}
								</Table.Cell>
								<Table.Cell class="text-muted-foreground">{ws.t(scopeLabel(t.scope))}</Table.Cell>
								<Table.Cell class="hidden text-muted-foreground sm:table-cell">
									{ws.t(`ui.ws.contract.kind_${t.kind}`)}
								</Table.Cell>
								<Table.Cell class="hidden font-mono text-xs tabular-nums md:table-cell">
									{t.currentVersionNumber ?? '–'}
								</Table.Cell>
								<Table.Cell>
									{#if editable}<DropdownMenu.Root>
											<DropdownMenu.Trigger>
												{#snippet child({ props })}<Button
														{...props}
														variant="ghost"
														size="icon"
														class="size-8 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 aria-expanded:opacity-100 [@media(hover:none)]:opacity-100"
														aria-label={ws.t('ui.ws.contract.actions_for', { title: t.title })}
													>
														<Ellipsis class="size-4" aria-hidden="true" />
													</Button>{/snippet}
											</DropdownMenu.Trigger>
											<DropdownMenu.Content align="end">
												<DropdownMenu.Item onclick={() => edit(t.id)}>{ws.t('ui.ws.edit')}</DropdownMenu.Item>
												<DropdownMenu.Item onclick={() => edit(t.id, true)}>
													{ws.t('ui.ws.contract.duplicate')}
												</DropdownMenu.Item>
												<DropdownMenu.Separator />
												<DropdownMenu.Item class="text-destructive" onclick={() => archive(t.id, t.title)}>
													{ws.t('ui.ws.contract.retire')}
												</DropdownMenu.Item>
											</DropdownMenu.Content>
										</DropdownMenu.Root>{/if}
								</Table.Cell>
							</Table.Row>
						{:else}<Table.Row>
								<Table.Cell colspan={5} class="text-muted-foreground">
									{ws.t('ui.ws.contract.templates_none_found')}
								</Table.Cell>
							</Table.Row>{/each}
					</Table.Body>
				</Table.Root>
			</div>
		{/if}
	{/snippet}
</AsyncView>
<NewTemplateDialog
	bind:open={creating}
	templates={(list.data ?? []).filter((t) => canAccessContracts(ws.session, t.scope, 'write'))}
	{start}
	copy={(id) => edit(id, true)}
/>
<ConfirmDialog bind:request={confirm} />
