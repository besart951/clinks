<script lang="ts">
	import { billingKey } from '#lib/features/media/billing';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import Tag from '@lucide/svelte/icons/tag';

	import { onMount } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import type { ViewerContext, ViewerSummary } from '@clinks/contracts/media-viewer';
	import type { PublicOffer } from '@clinks/contracts/media-offers';
	import { publicRoutes, routeHash } from '@clinks/contracts/public-links';
	import { useMediaLanguage } from '#lib/features/media/public-language';
	import MediaLanguage from '#lib/components/media/MediaLanguage.svelte';
	import { mediaViewerRepository } from '#lib/composition/media/viewer';
	import { publicOffers, startMediaCheckout } from '#lib/composition/media/shop';
	const lang = useMediaLanguage(),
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
<main
	lang={lang.locale}
	class="mobile-page mx-auto grid min-w-0 max-w-3xl grid-cols-1 gap-4 px-3 py-4 wrap-anywhere sm:px-5 sm:py-6 [&_button]:min-h-11 [&_button]:h-auto [&_button]:whitespace-normal [&_button]:max-w-full [&_a]:min-h-11 [&_a]:h-auto [&_a]:max-w-full [&_a]:whitespace-normal"
>
	<header class="flex flex-wrap items-center justify-between gap-2">
		<a
			class="inline-flex w-fit items-center gap-2 text-sm underline underline-offset-4"
			href={routeHash(publicRoutes.mediaCatalog(ctx.tenantId, ctx.scope))}
		>
			<ArrowLeft aria-hidden="true" class="size-4 shrink-0" />{t('ui.ws.videos.library')}
		</a>
		<MediaLanguage />
	</header>
	<h1 class="text-xl font-semibold sm:text-2xl">{t('ui.ws.videos.offers')}</h1>
	{#if error}<p role="alert">{t('ui.ws.videos.unavailable')}</p>
		<Button variant="outline" onclick={load}>{t('ui.ws.media.reload')}</Button>
	{:else if offers}
		{#if !offers.length}<p class="mobile-panel max-md:p-4">{t('ui.ws.videos.no_offers')}</p>{/if}
		{#each offers as o (o.versionId)}<article
				class="grid min-w-0 grid-cols-1 gap-3 mobile-panel rounded-(--detail-radius) border bg-card p-3 max-md:p-4 sm:p-4"
			>
				<h2 class="flex min-w-0 items-start gap-2 border-b pb-3 text-base font-semibold wrap-anywhere">
					<Tag class="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" /><span>{o.title}</span>
				</h2>
				<p class="text-sm text-muted-foreground">{o.seller}</p>
				<p class="font-semibold tabular-nums">
					{new Intl.NumberFormat(lang.locale, { style: 'currency', currency: 'CHF' }).format(o.amountRappen / 100)} · {t(
						billingKey(o),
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
