<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import type { ViewerContext, ViewerSummary } from '@clinks/contracts/media-viewer';
	import type { PublicOffer } from '@clinks/contracts/media-offers';
	import { publicRoutes, routeHash } from '@clinks/contracts/public-links';
	import { PublicBookingLocale } from '#lib/features/booking/public-locale.svelte';
	import { mediaViewerRepository } from '#lib/data/media-viewer';
	import { publicOffers, startMediaCheckout } from '#lib/data/media-shop';
	const billingKeys = {
		day: ['ui.ws.videos.billing_day', 'ui.ws.videos.billing_day_single'],
		month: ['ui.ws.videos.billing_month', 'ui.ws.videos.billing_month_single'],
		year: ['ui.ws.videos.billing_year', 'ui.ws.videos.billing_year_single'],
	} as const;
	const lang = new PublicBookingLocale(),
		t = lang.t;
	let { ctx }: { ctx: ViewerContext } = $props();
	let offers = $state<PublicOffer[] | null>(null),
		viewer = $state<ViewerSummary | null>(null),
		error = $state(false),
		orderError = $state(false),
		pending = $state('');
	async function load() {
		error = false;
		try {
			offers = await publicOffers(ctx);
			if (offers.some((o) => o.checkoutReady))
				viewer = await (await mediaViewerRepository(ctx, { t, locale: () => lang.locale })).current();
		} catch {
			error = true;
		}
	}
	async function checkout(o: PublicOffer) {
		if (!viewer || pending || !o.checkoutReady) return;
		pending = o.versionId;
		orderError = false;
		try {
			await startMediaCheckout(ctx, viewer.viewerId, o.versionId, { t, locale: () => lang.locale });
		} catch {
			orderError = true;
		} finally {
			pending = '';
		}
	}
	onMount(() => {
		void load();
	});
</script>

<svelte:head>
	<title>{t('ui.ws.videos.offers')} · CLinks</title><meta name="referrer" content="no-referrer" />
</svelte:head>
<main class="mx-auto grid min-w-0 max-w-3xl gap-4 px-4 py-8">
	<a class="w-fit underline" href={routeHash(publicRoutes.mediaCatalog(ctx.tenantId, ctx.scope))}>
		{t('ui.ws.videos.library')}
	</a>
	<h1 class="text-3xl font-semibold">{t('ui.ws.videos.offers')}</h1>
	{#if error}<p role="alert">{t('ui.ws.videos.unavailable')}</p>
		<Button variant="outline" onclick={load}>{t('ui.ws.media.reload')}</Button>
	{:else if offers}
		{#if !offers.length}<p>{t('ui.ws.videos.no_offers')}</p>{/if}
		{#each offers as o (o.versionId)}<article class="grid min-w-0 gap-3 rounded-xl border p-4">
				<h2 class="break-words text-xl font-semibold">{o.title}</h2>
				<p>{o.seller}</p>
				<p class="font-semibold">
					{new Intl.NumberFormat(lang.locale, { style: 'currency', currency: 'CHF' }).format(o.amountRappen / 100)} · {t(
						billingKeys[o.unit][o.units === 1 ? 1 : 0],
						{ count: o.units },
					)}
				</p>
				<ul class="list-inside list-disc">
					{#each o.items as entry (entry.kind + '/' + entry.id)}<li class="break-words">{entry.title}</li>{/each}
				</ul>
				<p class="whitespace-pre-line break-words">{o.terms}</p>
				{#if o.checkoutReady}{#if viewer}<Button disabled={!!pending} onclick={() => checkout(o)}>
							{t('ui.ws.videos.buy')}
						</Button>
					{:else}<Button href={routeHash(publicRoutes.mediaViewer(ctx.tenantId, ctx.scope) + '?return=offers')}>
							{t('ui.ws.videos.login_buy')}
						</Button>{/if}
				{:else}<p class="text-sm text-muted-foreground">{t('ui.ws.videos.sales_closed')}</p>{/if}
			</article>{/each}
		{#if orderError}<p role="alert">{t('ui.ws.videos.checkout_failed')}</p>{/if}
	{:else}<p role="status">{t('ui.loading')}</p>{/if}
</main>
