<script lang="ts">
	import { billingKey } from '#lib/features/media/billing';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Pause from '@lucide/svelte/icons/pause';
	import Play from '@lucide/svelte/icons/play';

	import MediaHeader from './MediaHeader.svelte';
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
	let { scope, version }: { scope: MediaScope; version?: string } = $props();
	const workspace = useWorkspace();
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
			error = workspace.message(e);
		} finally {
			busy = false;
		}
	}
	const load = () => run(() => workspace.mediaOffers.list(scope));
	const save = (input: OfferWrite) => run(() => workspace.mediaOffers.save(scope, input), true);
	onMount(() => {
		void load();
	});
</script>

{#snippet actions()}
	{#if data && editing === undefined && data.merchants.length && data.choices.length && (!version || data.choices.some((c) => c.id === version))}<Button
			onclick={() => (editing = null)}
		>
			{workspace.t('ui.ws.offers.add')}
		</Button>{/if}
{/snippet}
{#if version}{@render actions()}{:else}<MediaHeader {actions} />{/if}
{#if error}<p role="alert">{error}</p>
	<Button variant="outline" disabled={busy} onclick={load}>{workspace.t('ui.ws.offers.reload')}</Button>{/if}
{#if data}
	{#if version && data.merchants.length && !data.choices.some((c) => c.id === version)}<p>
			{workspace.t('ui.ws.studio.missing')}
		</p>{/if}
	{#if editing !== undefined}{#key editing?.versionId}<OfferForm
				data={{ ...data, version }}
				value={editing}
				{busy}
				{save}
				cancel={() => (editing = undefined)}
			/>{/key}
	{:else}
		{#if !data.merchants.length}<EmptyState
				icon={Store}
				title={workspace.t('ui.ws.offers.no_merchant_title')}
				description={workspace.t('ui.ws.offers.no_merchant')}
			/>{:else if !data.choices.length}<EmptyState
				icon={Clapperboard}
				title={workspace.t('ui.ws.offers.no_choices_title')}
				description={workspace.t('ui.ws.offers.no_choices')}
			>
				{#snippet action()}<Button variant="outline" href={href('/media/' + scope)}>
						{workspace.t('ui.ws.offers.to_editorial')}
					</Button>{/snippet}
			</EmptyState>{:else if !data.offers.length}<EmptyState
				icon={Tag}
				title={workspace.t('ui.ws.offers.empty')}
			/>{/if}
		<ul class="@container grid min-w-0 grid-cols-1 gap-3">
			{#each data.offers.filter((row) => !version || row.items.some((item) => item.id === version)) as row (row.id)}<li
					class="grid min-w-0 grid-cols-1 gap-3 rounded-(--detail-radius) border bg-card p-3 @xl:grid-cols-[minmax(0,1fr)_auto] @xl:items-center @xl:p-4"
				>
					<div class="flex min-w-0 items-start gap-2.5">
						<Tag aria-hidden="true" class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
						<div class="min-w-0 space-y-1 text-sm wrap-anywhere">
							<h2 class="font-semibold">{row.title}</h2>
							<p class="flex flex-wrap items-baseline gap-x-2 text-muted-foreground tabular-nums">
								<span class="font-medium text-foreground">
									{new Intl.NumberFormat(workspace.i18n.locale, { style: 'currency', currency: 'CHF' }).format(
										row.amountRappen / 100,
									)}
								</span><span class="min-w-0 text-balance">{workspace.t(billingKey(row), { count: row.units })}</span>
							</p>

							{#if scope === 'physio' && (row.unit !== 'day' || row.practiceSubscription)}
								<details class="my-2">
									<summary class="cursor-pointer font-medium text-primary">
										{workspace.t(row.practiceSubscription ? 'ui.ws.physio_studio.active' : 'ui.ws.physio_studio.map')}
									</summary>
									<p class="text-sm my-2">{workspace.t('ui.ws.physio_studio.impact')}</p>
									{#if data.subscriptions}<p>
											{workspace.t('ui.ws.physio_studio.matched')} · {data.subscriptions.find((s) => s.id === row.id)
												?.count ?? 0}
										</p>
										<p class="wrap-anywhere">{data.playlists?.join(' · ')}</p>{/if}
									<Button
										size="sm"
										disabled={busy}
										variant="outline"
										onclick={() =>
											run(async () => {
												await workspace.mediaOffers.subscription(scope, {
													id: row.id,
													revision: row.revision,
													enabled: !row.practiceSubscription,
												});
												return workspace.mediaOffers.list(scope);
											})}
									>
										{workspace.t(
											row.practiceSubscription ? 'ui.ws.physio_studio.withdraw' : 'ui.ws.physio_studio.apply',
										)}
									</Button>
								</details>{/if}
							{#if row.paused}<p class="flex items-center gap-1 text-xs font-medium">
									<Pause class="size-3" aria-hidden="true" />{workspace.t('ui.ws.offers.paused_state')}
								</p>{/if}
						</div>
					</div>
					<div
						class="flex min-w-0 flex-wrap items-center gap-2 border-t pt-3 @xl:border-t-0 @xl:pt-0 [&_button]:h-auto [&_button]:min-h-11 [&_button]:max-w-full [&_button]:whitespace-normal @max-xl:[&_button]:grow"
					>
						<Button variant="outline" disabled={busy} onclick={() => (editing = row)}>
							<Pencil aria-hidden="true" />
							{workspace.t('ui.ws.offers.edit')}
						</Button>
						<Button
							variant="outline"
							disabled={busy}
							onclick={() =>
								run(() =>
									workspace.mediaOffers.pause(scope, { id: row.id, revision: row.revision, paused: !row.paused }),
								)}
						>
							{#if row.paused}<Play aria-hidden="true" />{:else}<Pause aria-hidden="true" />{/if}{workspace.t(
								row.paused ? 'ui.ws.offers.resume' : 'ui.ws.offers.pause',
							)}
						</Button>
					</div>
				</li>{/each}
		</ul>{/if}
{:else if busy}<p role="status">{workspace.t('ui.ws.offers.loading')}</p>{/if}
