<script lang="ts">
	import Library from '@lucide/svelte/icons/library';
	import FileText from '@lucide/svelte/icons/file-text';

	import { contractStarterTemplates } from '@clinks/domain/contract-starters';
	import { templatesWithDefaults } from '#lib/features/contracts/default-templates';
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
	import ConfirmDialog from '../common/ConfirmDialog.svelte';
	import { type ConfirmRequest } from '#lib/state/confirmation';
	import NewTemplateDialog from './NewTemplateDialog.svelte';
	import StarterLibrary from './StarterLibrary.svelte';
	import TemplatePreview from './TemplatePreview.svelte';
	import type { ListView } from '#lib/state/view-types';
	import type { TemplateDto } from '@clinks/contracts/contracts';
	import type { StudioStart } from '#lib/features/contracts/template-origin';

	/** The templates as a table: open one by its name, the rest in the row's menu; «Neue Vorlage» asks how to start. */
	let {
		filters,
		view = 'table',
		creating = $bindable(false),
		studio,
	}: {
		filters: { scope?: ContractScope; q: string };
		view?: ListView;
		creating: boolean;
		studio: { edit: (id: string, duplicate?: boolean) => void; start: (how: StudioStart) => void };
	} = $props();
	const { scope, q } = $derived(filters);
	const { edit, start } = $derived(studio);
	const workspace = useWorkspace();
	const list = new Resource(workspace.changes, [], () => templatesWithDefaults(workspace, scope));
	const writable = $derived(
		contractAreas(workspace.session, 'write').some((a) => a !== 'finance' && (!scope || a === scope)),
	);
	let library = $state(false),
		added = $state<number | null>(null),
		busy = $state(false),
		confirm = $state<ConfirmRequest | null>(null);
	onMount(() => list.connect());
	const shown = $derived(
		(list.data ?? []).filter((t) => !q || t.title.toLocaleLowerCase('de').includes(q.toLocaleLowerCase('de'))),
	);
	async function seed() {
		if (busy) return;
		busy = true;
		try {
			const locale = workspace.i18n.locale === 'de-CH' ? 'de-CH' : 'en-US';
			const keys = contractStarterTemplates
				.filter((t) => t.locale === locale && (!scope || t.scope === scope))
				.map((t) => t.key);
			if (keys.length) await workspace.run(() => workspace.contractTemplatesRepo.seed({ keys, locale }));
			await list.reload();
		} finally {
			busy = false;
		}
	}
	function archive(id: string, title: string) {
		confirm = {
			title: workspace.t('ui.ws.contract.retire'),
			description: workspace.t('ui.ws.contract.retire_help', { title }),
			confirmLabel: workspace.t('ui.ws.contract.retire'),
			destructive: true,
			onConfirm: async () => {
				await workspace.run(() => workspace.contractTemplatesRepo.archive(id));
				await list.reload();
			},
		};
	}
</script>

{#snippet actions(t: TemplateDto, reveal: string)}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}<Button
					{...props}
					variant="ghost"
					size="icon"
					class="size-8 max-sm:opacity-100 pointer-coarse:size-11 {reveal}"
					aria-label={workspace.t('ui.ws.contract.actions_for', { title: t.title })}
				>
					<Ellipsis class="size-4" aria-hidden="true" />
				</Button>{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end">
			<DropdownMenu.Item onclick={() => edit(t.id)}>{workspace.t('ui.ws.edit')}</DropdownMenu.Item>
			<DropdownMenu.Item onclick={() => edit(t.id, true)}>{workspace.t('ui.ws.contract.duplicate')}</DropdownMenu.Item>
			<DropdownMenu.Separator />
			<DropdownMenu.Item class="text-destructive" onclick={() => archive(t.id, t.title)}>
				{workspace.t('ui.ws.contract.retire')}
			</DropdownMenu.Item>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{/snippet}

{#if writable}
	<div class="flex flex-wrap items-center gap-2">
		<Button
			variant="outline"
			class="min-h-11"
			onclick={() => {
				added = null;
				library = true;
			}}
		>
			<Library class="size-4" aria-hidden="true" />{workspace.t('ui.ws.contract.library')}
		</Button>
		{#if added !== null}<span role="status" class="text-muted-foreground text-sm">
				{workspace.t(added ? 'ui.ws.contract.library_done' : 'ui.ws.contract.library_exists', { count: added })}
			</span>{/if}
	</div>
	{#if library}<StarterLibrary
			{scope}
			close={() => (library = false)}
			added={(count) => {
				added = count;
				library = false;
				void list.reload();
			}}
		/>{/if}
{/if}
<AsyncView resource={list}>
	{#snippet children(rows)}
		{#if rows.length === 0}
			<div class="grid justify-items-start gap-3 rounded-lg border border-dashed p-6">
				<p class="text-sm text-muted-foreground">{workspace.t('ui.ws.contract.templates_empty')}</p>
				{#if writable}<Button variant="outline" disabled={busy} onclick={seed}>
						{workspace.t('ui.ws.contract.seed')}
					</Button>{/if}
			</div>
		{:else if view === 'cards'}
			{#if shown.length === 0}<p class="text-muted-foreground text-sm">
					{workspace.t('ui.ws.contract.templates_none_found')}
				</p>{/if}
			<ul
				class="grid grid-cols-[repeat(auto-fill,minmax(min(10rem,100%),1fr))] gap-3 sm:grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] sm:gap-4"
			>
				{#each shown as t (t.id)}{@const editable = canAccessContracts(workspace.session, t.scope, 'write')}
					<li>
						<article class="bg-card flex h-full flex-col overflow-hidden rounded-lg border">
							<TemplatePreview template={t} />
							<header class="flex items-start gap-2 px-3 pt-3">
								<h3 class="min-w-0 flex-1 text-sm font-medium hyphens-auto [overflow-wrap:break-word]">
									{#if editable}<button type="button" class="text-left hover:underline" onclick={() => edit(t.id)}>
											{t.title}
										</button>{:else}{t.title}{/if}
								</h3>
								{#if editable}{@render actions(t, '-me-1 -mt-1')}{/if}
							</header>
							<div class="grid gap-1 px-3 pt-1 pb-3">
								{#if t.description}<p class="text-muted-foreground line-clamp-3 text-xs">{t.description}</p>{/if}
								<p class="text-muted-foreground text-xs">
									{workspace.t(scopeLabel(t.scope))} · {workspace.t(`ui.ws.contract.kind_${t.kind}`)} · {workspace.t(
										'ui.ws.contract.version',
										{ number: t.currentVersionNumber ?? '–' },
									)}
								</p>
							</div>
						</article>
					</li>
				{/each}
			</ul>
		{:else}
			<div class="overflow-x-auto rounded-[var(--detail-radius)] border bg-card">
				<Table.Root>
					<Table.Header>
						<Table.Row>
							<Table.Head>
								<span class="flex items-center gap-2">
									<FileText class="size-4 shrink-0" aria-hidden="true" />{workspace.t('ui.ws.contract.name')}
								</span>
							</Table.Head>
							{#if !scope}<Table.Head class="hidden sm:table-cell">
									{workspace.t('ui.ws.contract.scope')}
								</Table.Head>{/if}
							<Table.Head class="hidden sm:table-cell">{workspace.t('ui.ws.contract.format_kind')}</Table.Head>
							<Table.Head class="hidden md:table-cell">{workspace.t('ui.ws.contract.version_head')}</Table.Head>
							<Table.Head class="w-12"><span class="sr-only">{workspace.t('ui.ws.more_actions')}</span></Table.Head>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each shown as t (t.id)}{@const editable = canAccessContracts(workspace.session, t.scope, 'write')}
							<Table.Row class="group">
								<Table.Cell class="font-medium whitespace-normal [overflow-wrap:anywhere]">
									{#if editable}<button
											type="button"
											class="min-h-8 max-w-full text-start hyphens-auto hover:underline pointer-coarse:min-h-11"
											onclick={() => edit(t.id)}
										>
											{t.title}
										</button>{:else}{t.title}{/if}
									{#if !scope}<span class="block text-xs text-muted-foreground font-normal sm:hidden">
											{workspace.t(scopeLabel(t.scope))}
										</span>{/if}
								</Table.Cell>
								{#if !scope}<Table.Cell class="hidden sm:table-cell text-muted-foreground">
										{workspace.t(scopeLabel(t.scope))}
									</Table.Cell>{/if}
								<Table.Cell class="hidden text-muted-foreground sm:table-cell">
									{workspace.t(`ui.ws.contract.kind_${t.kind}`)}
								</Table.Cell>
								<Table.Cell class="hidden font-mono text-xs tabular-nums md:table-cell">
									{t.currentVersionNumber ?? '–'}
								</Table.Cell>
								<Table.Cell>
									{#if editable}{@render actions(
											t,
											'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 aria-expanded:opacity-100 [@media(hover:none)]:opacity-100',
										)}{/if}
								</Table.Cell>
							</Table.Row>
						{:else}<Table.Row>
								<Table.Cell colspan={scope ? 4 : 5} class="text-muted-foreground">
									{workspace.t('ui.ws.contract.templates_none_found')}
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
	templates={(list.data ?? []).filter((t) => canAccessContracts(workspace.session, t.scope, 'write'))}
	{start}
	copy={(id) => edit(id, true)}
/>
<ConfirmDialog bind:request={confirm} />
