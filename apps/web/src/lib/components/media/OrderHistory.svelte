<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { publicRoutes } from '@clinks/contracts/public-links';
	import type { ViewerContext } from '@clinks/contracts/media-viewer';
	import type { MediaOrderView } from '@clinks/contracts/media-orders';
	import { mediaOrdersRepository } from '#lib/data/media-orders';
	import { MockApiError } from '#lib/data/database';
	import { href } from '#lib/navigation';
	import type { PublicBookingLocale } from '#lib/features/booking/public-locale.svelte';
	let { ctx, lang }: { ctx: ViewerContext; lang: PublicBookingLocale } = $props();
	let rows = $state<MediaOrderView[] | null>(null),
		busy = $state(false),
		error = $state(''),
		signedOut = $state(false),
		confirming = $state<string | null>(null);
	async function load(cancelId?: string) {
		if (busy) return;
		busy = true;
		error = '';
		try {
			const repo = await mediaOrdersRepository(ctx, { t: lang.t, locale: () => lang.locale });
			if (cancelId) await repo.cancel(cancelId);
			rows = await repo.list();
			confirming = null;
			signedOut = false;
		} catch (e) {
			signedOut = e instanceof MockApiError && e.code === 'unauthorized';
			error = e instanceof Error ? e.message : lang.t('error.ws.unavailable');
		} finally {
			busy = false;
		}
	}
	onMount(() => {
		void load();
	});
</script>

<main class="mx-auto max-w-2xl space-y-5 px-4 py-8">
	<header class="flex flex-wrap items-center justify-between gap-3">
		<h1 class="text-2xl font-semibold">{lang.t('ui.ws.media_orders.title')}</h1>
		{#if !signedOut}<Button variant="outline" disabled={busy} onclick={() => load()}>
				{lang.t('ui.ws.offers.reload')}
			</Button>{/if}
	</header>
	{#if signedOut}<Button href={href(publicRoutes.mediaViewer(ctx.tenantId, ctx.scope))}>
			{lang.t('ui.ws.media_orders.signin')}
		</Button>
	{:else if error}<p role="alert">{error}</p>{/if}
	{#if !signedOut}
		{#if rows?.length === 0}<p>{lang.t('ui.ws.media_orders.empty')}</p>{/if}
		{#each rows ?? [] as order (order.id)}
			<article class="min-w-0 space-y-2 rounded-lg border p-4">
				<h2 class="break-words text-lg font-semibold">{order.title}</h2>
				<p>
					{order.seller} · {new Intl.NumberFormat(lang.locale, { style: 'currency', currency: 'CHF' }).format(
						order.amountRappen / 100,
					)} · {lang.t('ui.ws.offers.' + order.unit, { count: order.units })}
				</p>
				<p role="status">{lang.t('ui.ws.media_orders.' + order.status)}</p>
				{#each order.periods as p (p.id)}<div class="flex flex-wrap items-baseline justify-between gap-2">
						<span>
							{lang.day(p.from)} – {lang.day(p.until, { dateStyle: 'medium', timeStyle: 'short' })}{p.refunded
								? ' · ' + lang.t('ui.ws.media_orders.refunded')
								: ''}
						</span>
						{#if p.receipt}<a class="underline" href={p.receipt} target="_blank" rel="noreferrer">
								{lang.t('ui.ws.media_orders.receipt')}
							</a>{/if}
					</div>{/each}
				{#if order.canCancel}{#if confirming === order.id}<p>{lang.t('ui.ws.media_orders.confirm_text')}</p>
						<div class="flex flex-wrap gap-2">
							<Button disabled={busy} onclick={() => load(order.id)}>
								{lang.t('ui.ws.media_orders.confirm')}
							</Button><Button variant="outline" onclick={() => (confirming = null)}>
								{lang.t('ui.ws.offers.cancel')}
							</Button>
						</div>
					{:else}<Button variant="outline" onclick={() => (confirming = order.id)}>
							{lang.t('ui.ws.media_orders.cancel')}
						</Button>{/if}{/if}
			</article>
		{/each}
	{/if}
</main>
