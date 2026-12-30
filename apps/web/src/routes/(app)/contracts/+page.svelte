<script lang="ts">
	import Choice from '#lib/components/common/Choice.svelte';
	import { page } from '$app/state';
	import { href, routeQuery, setQuery } from '#lib/navigation';
	import { contractStatuses, type ContractStatus } from '@clinks/domain/contracts';
	import { contractAreas, scopeLabel, statusLabel } from '#lib/features/contracts/access';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Button } from '@clinks/ui/components/ui/button';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import TemplateList from '#lib/components/contracts/TemplateList.svelte';
	import ViewToggle from '#lib/components/common/ViewToggle.svelte';
	import { type ListView } from '#lib/state/view-types';
	import ContractList from '#lib/components/contracts/ContractList.svelte';
	import TemplateStudio from '#lib/components/contracts/TemplateStudio.svelte';
	import type { TemplateOrigin } from '#lib/features/contracts/template-origin';
	const viewKey = 'clinks.contracts.template_view';
	const workspace = useWorkspace(),
		areas = $derived(contractAreas(workspace.session)),
		writable = $derived(contractAreas(workspace.session, 'write')),
		query = $derived(routeQuery(page.url)),
		templates = $derived(query.get('tab') === 'templates');
	const scope = $derived(areas.find((s) => s === query.get('scope')));
	let status = $state<ContractStatus | ''>(''),
		search = $state(''),
		q = $state(''),
		creating = $state(false),
		templateView = $state<ListView>(workspace.platform.preferences.read<ListView>(viewKey, 'table')),
		editing = $state.raw<TemplateOrigin | null>(null);
	$effect(() => {
		const value = search.trim();
		const timer = setTimeout(() => (q = value), 180);
		return () => clearTimeout(timer);
	});
	async function edit(id: string, duplicate = false) {
		const version = workspace.session.scopeVersion;
		const original = await workspace.run(() => workspace.contractTemplatesRepo.get(id));
		if (
			original &&
			version === workspace.session.scopeVersion &&
			templates &&
			!editing &&
			writable.includes(original.scope)
		)
			editing = { original, duplicate };
	}
</script>

<svelte:head><title>{workspace.t('ui.ws.contract.title')} · CLinks</title></svelte:head>
{#if editing}
	<TemplateStudio
		scope={scope && writable.includes(scope) ? scope : writable[0]}
		origin={editing}
		done={() => (editing = null)}
	/>
{:else}
	<PageHeader title={workspace.t('ui.ws.contract.title')} about={workspace.t('ui.ws.contract.title_help')}>
		{#snippet actions()}{#if templates && writable.length}<Button onclick={() => (creating = true)}>
					{workspace.t('ui.ws.contract.new_template')}
				</Button>{/if}{/snippet}
	</PageHeader>
	{#if areas.length}<div class="contracts-page grid min-w-0 gap-4">
			<nav class="flex gap-1 border-b" aria-label={workspace.t('ui.ws.contract.title')}>
				{#each ['contracts', 'templates'] as tab (tab)}{@const current = (tab === 'templates') === templates}<a
						href={href('/contracts?tab=' + tab)}
						class="inline-flex min-h-11 items-center px-3 text-sm font-medium {current
							? 'text-foreground shadow-[inset_0_-2px_0_var(--foreground)]'
							: 'text-muted-foreground hover:text-foreground'}"
						aria-current={current ? 'page' : undefined}
						onclick={(e) => {
							e.preventDefault();
							void setQuery(page.url, { tab });
						}}
					>
						{workspace.t('ui.ws.contract.' + tab)}
					</a>{/each}
			</nav>
			<div class="contract-filters flex flex-wrap items-center gap-2">
				<label class="min-w-0 sm:w-72 sm:flex-none {templates ? 'flex-1' : 'w-full'}">
					<span class="sr-only">
						{workspace.t(templates ? 'ui.ws.contract.search_templates' : 'ui.ws.contract.search')}
					</span>
					<Input
						type="search"
						placeholder={workspace.t(templates ? 'ui.ws.contract.search_templates' : 'ui.ws.contract.search')}
						bind:value={search}
					/>
				</label>
				{#if areas.length > 1}<div
						class="flex flex-wrap gap-1 max-sm:order-2 max-sm:w-full"
						role="group"
						aria-label={workspace.t('ui.ws.contract.scope')}
					>
						{#each [undefined, ...areas] as a (a ?? 'all')}<button
								type="button"
								class="min-h-8 rounded-full border px-3 text-sm aria-pressed:border-input aria-pressed:bg-accent pointer-coarse:min-h-10"
								aria-pressed={scope === a}
								onclick={() => setQuery(page.url, { scope: a ?? null })}
							>
								{workspace.t(a ? scopeLabel(a) : 'ui.ws.contract.all')}
							</button>{/each}
					</div>{/if}
				{#if templates}<div class="ms-auto max-sm:order-1">
						<ViewToggle
							view={templateView}
							onchange={(view) => {
								templateView = view;
								workspace.platform.preferences.write(viewKey, view);
							}}
						/>
					</div>{/if}
				{#if !templates}<label class="flex min-w-0 items-center gap-2 text-sm max-sm:w-full">
						<span class="text-muted-foreground">{workspace.t('ui.ws.contract.status')}</span>
						<Choice
							field={{ class: 'min-w-0 flex-1 sm:w-44 sm:flex-none', label: workspace.t('ui.ws.contract.status') }}
							bind:value={status}
							options={[
								{ value: '', label: workspace.t('ui.ws.contract.all') },
								...contractStatuses.map((s) => ({ value: s, label: workspace.t(statusLabel(s)) })),
							]}
						/>
					</label>{/if}
			</div>
			{#key JSON.stringify( [workspace.session.tenantId, scope, templates, status, templates ? '' : q] )}{#if templates}<TemplateList
						filters={{ scope, q }}
						view={templateView}
						bind:creating
						studio={{ edit, start: (how) => (editing = { start: how }) }}
					/>{:else}<ContractList filters={{ scope, status: status || undefined, q }} />{/if}{/key}
		</div>
	{:else}<p>{workspace.t('error.forbidden')}</p>{/if}
{/if}

<style>
	/* No contracts yet: nothing to search or filter, so the filters wait until there is something. */
	.contracts-page:has(:global([data-contracts-empty])) .contract-filters {
		display: none;
	}
</style>
