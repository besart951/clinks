<script lang="ts">
	import MediaLanguage from '#lib/components/media/MediaLanguage.svelte';
	import { billingKey } from '#lib/features/media/billing';
	import ReceiptText from '@lucide/svelte/icons/receipt-text';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import ExternalLink from '@lucide/svelte/icons/external-link';

	import { onMount } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { publicRoutes } from '@clinks/contracts/public-links';
	import type { ViewerContext } from '@clinks/contracts/media-viewer';
	import type { MediaOrderView } from '@clinks/contracts/media-orders';
	import { mediaOrdersRepository } from '#lib/composition/media/orders';
	import { ApiError } from '#lib/data/api-error';
	import { href } from '#lib/navigation';
	import { mediaNotice } from '#lib/features/media/public-language';
	import type { PublicBookingLocale } from '#lib/features/booking/public-locale.svelte';
	let { ctx, lang }: { ctx: ViewerContext; lang: PublicBookingLocale } = $props();
	let rows = $state<MediaOrderView[] | null>(null),
		busy = $state(false),
		failure = $state.raw<unknown>(null),
		signedOut = $state(false),
		confirming = $state<string | null>(null);
	async function load(cancelId?: string) {
		if (busy) return;
		busy = true;
		failure = null;
		try {
			const repo = await mediaOrdersRepository(ctx, { t: lang.t, locale: () => lang.locale });
			if (cancelId) {
				if (!repo.cancel) throw new Error(lang.t('error.billing.unavailable'));
				await repo.cancel(cancelId);
			}
			rows = await repo.list();
			confirming = null;
			signedOut = false;
		} catch (e) {
			signedOut = e instanceof ApiError && e.code === 'unauthorized';
			failure = e;
		} finally {
			busy = false;
		}
	}
	onMount(() => {
		void load();
	});
</script>

<main
	lang={lang.locale}
	class="mobile-page mx-auto max-w-2xl space-y-4 px-3 py-5 wrap-anywhere sm:px-5 sm:py-7 [&_button]:min-h-11 [&_button]:h-auto [&_button]:whitespace-normal [&_button]:max-w-full [&_a]:min-h-11 [&_a]:h-auto [&_a]:max-w-full [&_a]:whitespace-normal"
>
	<header class="flex flex-wrap items-center justify-between gap-3">
		<h1 class="text-xl font-semibold sm:text-2xl">{lang.t('ui.ws.media_orders.title')}</h1>
		<div class="flex flex-wrap items-center gap-2">
			<MediaLanguage />
			{#if !signedOut}<Button variant="outline" disabled={busy} onclick={() => load()}>
					<RefreshCw aria-hidden="true" />{lang.t('ui.ws.offers.reload')}
				</Button>{/if}
		</div>
	</header>
	{#if signedOut}<Button href={href(publicRoutes.mediaViewer(ctx.tenantId, ctx.scope))}>
			{lang.t('ui.ws.media_orders.signin')}
		</Button>
	{:else if failure !== null}<p role="alert">{mediaNotice(failure, lang.t)}</p>{/if}
	{#if !signedOut}
		{#if rows?.length === 0}<p class="mobile-panel max-md:p-4">{lang.t('ui.ws.media_orders.empty')}</p>{/if}
		{#each rows ?? [] as order (order.id)}
			<article class="min-w-0 space-y-3 mobile-panel rounded-(--detail-radius) border bg-card p-3 max-md:p-4 sm:p-4">
				<h2 class="flex min-w-0 items-start gap-2 border-b pb-3 text-base font-semibold wrap-anywhere">
					<ReceiptText class="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" /><span>
						{order.title}
					</span>
				</h2>
				<p class="text-sm text-muted-foreground">{order.seller}</p>
				<p class="flex flex-wrap items-baseline gap-x-2 text-sm tabular-nums">
					<span class="font-semibold">
						{new Intl.NumberFormat(lang.locale, { style: 'currency', currency: 'CHF' }).format(
							order.amountRappen / 100,
						)}
					</span><span class="min-w-0 text-balance">{lang.t(billingKey(order), { count: order.units })}</span>
				</p>
				<p role="status" class="w-fit max-w-full rounded-lg bg-muted px-2 py-1 text-sm font-medium">
					{lang.t('ui.ws.media_orders.' + order.status)}
				</p>
				{#each order.periods as p (p.id)}<div
						class="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm text-muted-foreground"
					>
						<span>
							{lang.day(p.from, { dateStyle: 'medium' })} – {lang.day(p.until, {
								dateStyle: 'medium',
								timeStyle: 'short',
							})}{p.refunded ? ' · ' + lang.t('ui.ws.media_orders.refunded') : ''}
						</span>
						{#if p.receipt}<a
								class="inline-flex items-center gap-2 font-medium text-foreground underline underline-offset-4"
								href={p.receipt}
								target="_blank"
								rel="noreferrer"
							>
								{lang.t('ui.ws.media_orders.receipt')}<ExternalLink class="size-4 shrink-0" aria-hidden="true" />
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
