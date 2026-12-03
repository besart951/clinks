<script lang="ts">
	import { onMount } from 'svelte';
	import type { MediaScope } from '@clinks/domain/media';
	import type { OfferManagement, OfferView, OfferWrite } from '@clinks/contracts/media-offers';
	import { Button } from '@clinks/ui/components/ui/button';
	import { useWorkspace } from '#lib/workspace.svelte';
	import OfferForm from './OfferForm.svelte';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import { href } from '#lib/navigation';
	import Store from '@lucide/svelte/icons/store';
	import Clapperboard from '@lucide/svelte/icons/clapperboard';
	import Tag from '@lucide/svelte/icons/tag';
	let { scope }: { scope: MediaScope } = $props();
	const w = useWorkspace();
	let data = $state<OfferManagement | null>(null),
		busy = $state(false),
		error = $state(''),
		editing = $state<OfferView | null | undefined>(undefined);
	async function run(work: () => Promise<OfferManagement>, close = false) {
		if (busy) return;
		busy = true;
		error = '';
		try {
			data = await work();
			if (close) editing = undefined;
		} catch (e) {
			error = w.message(e);
		} finally {
			busy = false;
		}
	}
	const load = () => run(() => w.mediaOffers.list(scope));
	const save = (input: OfferWrite) => run(() => w.mediaOffers.save(scope, input), true);
	onMount(() => {
		void load();
	});
</script>

<header class="mb-4 flex flex-wrap items-center justify-between gap-3">
	<h1 class="text-2xl font-semibold">{w.t('ui.ws.offers.title')}</h1>
	{#if data && editing === undefined && data.merchants.length && data.choices.length}<Button
			onclick={() => (editing = null)}
		>
			{w.t('ui.ws.offers.add')}
		</Button>{/if}
</header>
{#if error}<p role="alert">{error}</p>
	<Button variant="outline" disabled={busy} onclick={load}>{w.t('ui.ws.offers.reload')}</Button>{/if}
{#if data}
	{#if editing !== undefined}{#key editing?.versionId}<OfferForm
				{data}
				value={editing}
				{busy}
				{save}
				cancel={() => (editing = undefined)}
			/>{/key}
	{:else}
		{#if !data.merchants.length}<EmptyState
				icon={Store}
				title={w.t('ui.ws.offers.no_merchant_title')}
				description={w.t('ui.ws.offers.no_merchant')}
			/>{:else if !data.choices.length}<EmptyState
				icon={Clapperboard}
				title={w.t('ui.ws.offers.no_choices_title')}
				description={w.t('ui.ws.offers.no_choices')}
			>
				{#snippet action()}<Button variant="outline" href={href('/media/' + scope)}>
						{w.t('ui.ws.offers.to_editorial')}
					</Button>{/snippet}
			</EmptyState>{:else if !data.offers.length}<EmptyState icon={Tag} title={w.t('ui.ws.offers.empty')} />{/if}
		<ul class="divide-y">
			{#each data.offers as row (row.id)}<li class="flex flex-wrap items-center gap-3 py-3">
					<div class="min-w-0 flex-1">
						<strong class="break-words">{row.title}</strong>
						<p>
							{new Intl.NumberFormat(w.i18n.locale, { style: 'currency', currency: 'CHF' }).format(
								row.amountRappen / 100,
							)} · {w.t('ui.ws.offers.' + row.unit, { count: row.units })}
						</p>
					</div>
					<Button variant="outline" disabled={busy} onclick={() => (editing = row)}>{w.t('ui.ws.offers.edit')}</Button>
					<Button
						variant="outline"
						disabled={busy}
						onclick={() =>
							run(() => w.mediaOffers.pause(scope, { id: row.id, revision: row.revision, paused: !row.paused }))}
					>
						{w.t(row.paused ? 'ui.ws.offers.resume' : 'ui.ws.offers.pause')}
					</Button>
				</li>{/each}
		</ul>{/if}
{:else if busy}<p role="status">{w.t('ui.ws.offers.loading')}</p>{/if}
