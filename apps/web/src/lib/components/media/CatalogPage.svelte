<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import { Input } from '@clinks/ui/components/ui/input';
	import { publicRoutes, routeHash } from '@clinks/contracts/public-links';
	import type { MediaScope } from '@clinks/domain/media';
	import type { CatalogPage } from '@clinks/contracts/media-catalog';
	import { PublicBookingLocale } from '#lib/features/booking/public-locale.svelte';
	import { publicMediaRepository, catalogPoster, type CatalogRepo } from '#lib/data/media-catalog';
	let { tenantId, scope }: { tenantId: string; scope: MediaScope } = $props();
	const lang = new PublicBookingLocale(),
		t = lang.t;
	let catalog = $state<CatalogPage | null>(null),
		repo = $state<CatalogRepo | null>(null),
		error = $state(false),
		busy = $state(true);
	let q = $state(''),
		category = $state(''),
		language = $state(''),
		page = $state(1),
		retry = $state(0);
	onMount(() => {
		let live = true;
		void publicMediaRepository(tenantId, scope).then(
			(r) => {
				if (live) repo = r;
			},
			() => {
				if (live) {
					error = true;
					busy = false;
				}
			},
		);
		return () => {
			live = false;
		};
	});
	$effect(() => {
		const r = repo,
			query = { q, category: category || undefined, language: language || undefined, page };
		void retry;
		if (!r) return;
		let live = true;
		busy = true;
		error = false;
		const timer = setTimeout(() => {
			void r
				.list(query)
				.then(
					(result) => {
						if (live) catalog = result;
					},
					() => {
						if (live) {
							catalog = null;
							error = true;
						}
					},
				)
				.finally(() => {
					if (live) busy = false;
				});
		}, 150);
		return () => {
			live = false;
			clearTimeout(timer);
		};
	});
</script>

<svelte:head>
	<title>{catalog?.practice ?? 'CLinks'} · {t('ui.ws.videos.library')}</title><meta
		name="referrer"
		content="no-referrer"
	/>
</svelte:head>
<main class="mx-auto grid w-full min-w-0 max-w-5xl gap-6 px-4 py-8 sm:px-8">
	<header class="flex flex-wrap items-start justify-between gap-3">
		<div class="min-w-0">
			<p class="break-words text-sm text-muted-foreground">{catalog?.practice ?? ''}</p>
			<h1 class="break-words text-3xl font-semibold">{catalog?.name || t('ui.ws.videos.library')}</h1>
		</div>
		<select
			class="rounded-md border bg-background p-2"
			aria-label={t('ui.ws.booking.language')}
			bind:value={lang.locale}
		>
			<option value="de-CH">Deutsch</option><option value="en-US">English</option>
		</select>
	</header>
	{#if catalog}<nav class="flex flex-wrap gap-2" aria-label={t('ui.ws.videos.practice')}>
			{#if catalog.bookingUrl}<Button variant="outline" href={catalog.bookingUrl}>
					{t('ui.ws.booking.title')}
				</Button>{/if}
			<Button variant="outline" href={routeHash(publicRoutes.mediaViewer(tenantId, scope))}>
				{t('ui.ws.videos.account')}
			</Button>
			{#if catalog.sales}<Button href={routeHash(publicRoutes.mediaCatalogOffers(tenantId, scope))}>
					{t('ui.ws.videos.offers')}
				</Button>{/if}
		</nav>
		<div class="grid gap-3 sm:grid-cols-3">
			<label class="grid gap-1 text-sm">
				{t('ui.ws.videos.search')}<Input
					type="search"
					maxlength={120}
					bind:value={q}
					oninput={() => {
						page = 1;
					}}
				/>
			</label>
			{#if catalog.categories.length}<div class="grid min-w-0 gap-1 text-sm">
					<span>{t('ui.ws.media.categories')}</span><SearchPicker
						translate={t}
						value={category}
						label={t('ui.ws.media.categories')}
						options={[
							{ value: 'all', label: t('ui.ws.videos.all') },
							...catalog.categories.map((c) => ({ value: c.id, label: c.name })),
						]}
						placeholder={t('ui.ws.videos.all')}
						onchange={(v) => {
							category = v === 'all' ? '' : v;
							page = 1;
						}}
					/>
				</div>{/if}
			{#if catalog.languages.length}<label class="grid gap-1 text-sm">
					{t('ui.ws.editorial.language')}<select
						class="min-w-0 rounded-md border bg-background p-2"
						bind:value={language}
						onchange={() => {
							page = 1;
						}}
					>
						<option value="">{t('ui.ws.videos.all')}</option>{#each catalog.languages as l (l)}<option value={l}>
								{l}
							</option>{/each}
					</select>
				</label>{/if}
		</div>
		{#if catalog.items.length}
			<ul class="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-busy={busy}>
				{#each catalog.items as item (item.kind + '/' + item.id)}<li class="min-w-0">
						<a
							class="grid h-full min-w-0 gap-2 rounded-xl border p-3 hover:bg-muted focus-visible:outline-2"
							href={routeHash(publicRoutes.mediaCatalogItem(tenantId, scope, item.kind, item.id))}
						>
							{#if item.poster}<img
									src={catalogPoster(tenantId, scope, item.id)}
									alt=""
									width="320"
									height="180"
									loading="lazy"
									decoding="async"
									referrerpolicy="no-referrer"
									class="aspect-video w-full rounded-md bg-muted object-cover"
								/>{/if}
							<span class="break-words font-medium">{item.title}</span><span class="text-sm text-muted-foreground">
								{t('ui.ws.editorial.' + item.kind)} · {Math.ceil(item.durationSeconds / 60)} min · {t(
									item.free ? 'ui.ws.videos.free' : 'ui.ws.videos.protected',
								)}
							</span>
						</a>
					</li>{/each}
			</ul>{:else if !busy}<p role="status">{t('ui.ws.videos.empty')}</p>{/if}
		{#if page > 1 || catalog.nextPage}<nav class="flex flex-wrap gap-2" aria-label={t('ui.ws.videos.pages')}>
				<Button
					variant="outline"
					disabled={busy || page === 1}
					onclick={() => {
						page--;
					}}
				>
					{t('ui.ws.videos.previous')}
				</Button>
				<Button
					variant="outline"
					disabled={busy || !catalog.nextPage}
					onclick={() => {
						if (catalog?.nextPage) page = catalog.nextPage;
					}}
				>
					{t('ui.ws.videos.next')}
				</Button>
			</nav>{/if}
	{/if}
	{#if busy}<p role="status">{t('ui.loading')}</p>{/if}{#if error}<p role="alert">{t('ui.ws.videos.unavailable')}</p>
		<Button
			variant="outline"
			onclick={() => {
				retry++;
			}}
		>
			{t('ui.ws.media.reload')}
		</Button>{/if}
</main>
