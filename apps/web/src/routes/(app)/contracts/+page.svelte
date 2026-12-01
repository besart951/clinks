<script lang="ts">
	import { page } from '$app/state';
	import { routeQuery, setQuery } from '#lib/navigation';
	import { contractStatuses, type ContractScope, type ContractStatus } from '@clinks/domain/contracts';
	import { contractAreas, scopeLabel, statusLabel } from '#lib/features/contracts/access';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Button } from '@clinks/ui/components/ui/button';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import TemplateList from '#lib/components/contracts/TemplateList.svelte';
	import ContractList from '#lib/components/contracts/ContractList.svelte';
	const ws = useWorkspace(),
		areas = $derived(contractAreas(ws.session)),
		query = $derived(routeQuery(page.url)),
		templates = $derived(query.get('tab') === 'templates');
	const scope = $derived(areas.find((s) => s === query.get('scope')));
	let status = $state<ContractStatus | ''>(''),
		search = $state(''),
		q = $state('');
	$effect(() => {
		const value = search.trim();
		const timer = setTimeout(() => (q = value), 180);
		return () => clearTimeout(timer);
	});
</script>

<svelte:head><title>{ws.t('ui.ws.contract.title')} · CLinks</title></svelte:head>
<PageHeader title={ws.t('ui.ws.contract.title')} />
{#if areas.length}<div class="grid min-w-0 gap-4">
		<nav class="flex flex-wrap gap-1" aria-label={ws.t('ui.ws.contract.title')}>
			{#each ['contracts', 'templates'] as tab (tab)}<Button
					class="min-h-11"
					variant={(tab === 'templates') === templates ? 'default' : 'outline'}
					aria-current={(tab === 'templates') === templates ? 'page' : undefined}
					onclick={() => setQuery(page.url, { tab })}
				>
					{ws.t('ui.ws.contract.' + tab)}
				</Button>{/each}
		</nav>
		<div class="flex flex-wrap items-end gap-3 text-sm">
			<label class="grid gap-1">
				{ws.t('ui.ws.contract.scope')}<select
					class="min-h-11 rounded border bg-background px-2"
					value={scope ?? ''}
					onchange={(e) => setQuery(page.url, { scope: e.currentTarget.value || null })}
				>
					<option value="">{ws.t('ui.ws.contract.all')}</option>{#each areas as a (a)}<option value={a}>
							{ws.t(scopeLabel(a))}
						</option>{/each}
				</select>
			</label>
			{#if !templates}<label class="grid gap-1">
					{ws.t('ui.ws.contract.status')}<select class="min-h-11 rounded border bg-background px-2" bind:value={status}>
						<option value="">{ws.t('ui.ws.contract.all')}</option>{#each contractStatuses as s (s)}<option value={s}>
								{ws.t(statusLabel(s))}
							</option>{/each}
					</select>
				</label>
				<label class="grid min-w-0 gap-1">
					{ws.t('ui.ws.contract.search')}<Input type="search" class="min-h-11" bind:value={search} />
				</label>{/if}
		</div>
		{#key JSON.stringify([ws.session.tenantId, scope, templates, status, q])}{#if templates}<TemplateList
					{scope}
				/>{:else}<ContractList filters={{ scope, status: status || undefined, q }} />{/if}{/key}
	</div>
{:else}<p>{ws.t('error.forbidden')}</p>{/if}
