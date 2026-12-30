<script lang="ts">
	import ContentLanguage from './ContentLanguage.svelte';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import UserRound from '@lucide/svelte/icons/user-round';
	import Tag from '@lucide/svelte/icons/tag';
	import Video from '@lucide/svelte/icons/video';
	import ListVideo from '@lucide/svelte/icons/list-video';
	import Search from '@lucide/svelte/icons/search';
	import LockKeyhole from '@lucide/svelte/icons/lock-keyhole';
	import CirclePlay from '@lucide/svelte/icons/circle-play';

	import { Button } from '@clinks/ui/components/ui/button';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import { Input } from '@clinks/ui/components/ui/input';
	import { publicRoutes, routeHash } from '@clinks/contracts/public-links';
	import type { MediaScope } from '@clinks/domain/media';
	import type { CatalogPage } from '@clinks/contracts/media-catalog';
	import { useMediaLanguage } from '#lib/features/media/public-language';
	import MediaDuration from './MediaDuration.svelte';
	import MediaLanguage from '#lib/components/media/MediaLanguage.svelte';
	import { publicMediaRepository, catalogPoster } from '#lib/composition/media/catalog';
	let { tenantId, scope }: { tenantId: string; scope: MediaScope } = $props();
	const lang = useMediaLanguage(),
		t = lang.t;
	let catalog = $state<CatalogPage | null>(null),
		error = $state(false),
		busy = $state(true);
	let q = $state(''),
		category = $state(''),
		language = $state(''),
		page = $state(1),
		retry = $state(0);
	$effect(() => {
		const context = { tenantId, scope },
			query = { q, category: category || undefined, language: language || undefined, page };
		void retry;
		const controller = new AbortController();
		busy = true;
		error = false;
		const timer = setTimeout(async () => {
			try {
				const r = await publicMediaRepository(context.tenantId, context.scope);
				const result = await r.list(query, controller.signal);
				if (!controller.signal.aborted) catalog = result;
			} catch {
				if (!controller.signal.aborted) {
					catalog = null;
					error = true;
				}
			} finally {
				if (!controller.signal.aborted) busy = false;
			}
		}, 150);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	});
</script>

<svelte:head>
	<title>{catalog?.practice ?? 'CLinks'} · {t('ui.ws.videos.library')}</title><meta
		name="referrer"
		content="no-referrer"
	/>
</svelte:head>
<main
	lang={lang.locale}
	class="mobile-page mx-auto grid w-full min-w-0 max-w-5xl grid-cols-1 gap-4 px-3 py-5 wrap-anywhere sm:px-6 sm:py-7"
>
	<header class="flex flex-wrap items-center justify-between gap-3">
		<div class="min-w-0 flex-[1_1_10rem]">
			<p class="break-words text-sm text-muted-foreground">{catalog?.practice ?? ''}</p>
			<h1 class="break-words text-xl font-semibold leading-snug sm:text-2xl">
				{catalog?.name || t('ui.ws.videos.library')}
			</h1>
		</div>
		<MediaLanguage />
	</header>
	{#if catalog}<nav
			class="flex flex-wrap gap-2 max-md:[&_a]:flex-auto [&_button]:min-h-11 [&_button]:h-auto [&_button]:whitespace-normal [&_button]:max-w-full [&_a]:min-h-11 [&_a]:h-auto [&_a]:max-w-full [&_a]:whitespace-normal"
			aria-label={t('ui.ws.videos.practice')}
		>
			{#if catalog.bookingUrl}<Button variant="outline" href={catalog.bookingUrl}>
					<CalendarDays aria-hidden="true" />{t('ui.ws.booking.title')}
				</Button>{/if}
			<Button variant="outline" href={routeHash(publicRoutes.mediaViewer(tenantId, scope))}>
				<UserRound aria-hidden="true" />{t('ui.ws.videos.account')}
			</Button>
			{#if catalog.sales}<Button href={routeHash(publicRoutes.mediaCatalogOffers(tenantId, scope))}>
					<Tag aria-hidden="true" />{t('ui.ws.videos.offers')}
				</Button>{/if}
		</nav>
		<div
			class="grid min-w-0 grid-cols-1 gap-3 text-sm sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] sm:items-end [&_input]:min-h-11 [&_select]:min-h-11 [&_button[role=combobox]]:min-h-11 mobile-panel rounded-(--detail-radius) border bg-card p-3 max-md:p-4 sm:p-4"
		>
			<label class="grid gap-1 text-sm">
				<span class="flex min-w-0 items-center gap-1.5">
					<Search aria-hidden="true" class="size-4 text-muted-foreground" />{t('ui.ws.videos.search')}
				</span><Input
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
						source={{
							translate: t,
							options: [
								{ value: 'all', label: t('ui.ws.videos.all') },
								...catalog.categories.map((c) => ({ value: c.id, label: c.name })),
							],
						}}
						value={category}
						field={{ label: t('ui.ws.media.categories'), placeholder: t('ui.ws.videos.all') }}
						onchange={(v) => {
							category = v === 'all' ? '' : v;
							page = 1;
						}}
					/>
				</div>{/if}
			{#if catalog.languages.length}<label class="grid gap-1 text-sm">
					{t('ui.media.upload.language')}<select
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
		{#if catalog.items.some((item) => item.translations)}<ContentLanguage />{/if}
		{#if catalog.items.length}
			<ul class="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-busy={busy}>
				{#each catalog.items as item (item.kind + '/' + item.id)}<li class="min-w-0">
						<a
							class="grid h-full min-w-0 grid-cols-1 content-start gap-2 mobile-panel rounded-(--detail-radius) border bg-card p-3 max-md:p-4 hover:border-muted-foreground focus-visible:outline-2 focus-visible:outline-ring sm:p-4"
							href={routeHash(publicRoutes.mediaCatalogItem(tenantId, scope, item.kind, item.id))}
						>
							{#if item.cover || item.poster}<img
									src={item.cover ?? catalogPoster(tenantId, scope, item.id)}
									alt=""
									width="320"
									height="180"
									loading="lazy"
									decoding="async"
									referrerpolicy="no-referrer"
									class="aspect-video w-full rounded-md bg-muted object-cover"
								/>{/if}
							<span class="flex min-w-0 items-start gap-2 text-sm font-semibold leading-5">
								{#if item.kind === 'playlist'}<ListVideo
										class="mt-0.5 size-4 shrink-0 text-muted-foreground"
										aria-hidden="true"
									/>{:else}<Video class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{/if}<span
									class="min-w-0"
								>
									{lang.localize(item).title}
								</span>
							</span>
							<span class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
								<span>{t('ui.ws.editorial.' + item.kind)} <MediaDuration seconds={item.durationSeconds} /></span>
								<span class="inline-flex items-center gap-1">
									{#if item.free}<CirclePlay aria-hidden="true" class="size-3.5 text-success" />{:else}<LockKeyhole
											aria-hidden="true"
											class="size-3.5"
										/>{/if}{t(item.free ? 'ui.ws.videos.free' : 'ui.ws.videos.protected')}
								</span>
							</span>
						</a>
					</li>{/each}
			</ul>{:else if !busy}<p role="status">{t('ui.ws.videos.empty')}</p>{/if}
		{#if page > 1 || catalog.nextPage}<nav
				class="flex flex-wrap gap-2 [&_button]:min-h-11 [&_button]:h-auto [&_button]:whitespace-normal [&_button]:max-w-full [&_a]:min-h-11 [&_a]:h-auto [&_a]:max-w-full [&_a]:whitespace-normal"
				aria-label={t('ui.ws.videos.pages')}
			>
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
