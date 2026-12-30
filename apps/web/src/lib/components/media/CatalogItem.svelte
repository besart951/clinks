<script lang="ts">
	import ContentLanguage from './ContentLanguage.svelte';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import Video from '@lucide/svelte/icons/video';
	import ListVideo from '@lucide/svelte/icons/list-video';
	import LockKeyhole from '@lucide/svelte/icons/lock-keyhole';
	import CirclePlay from '@lucide/svelte/icons/circle-play';

	import { onMount } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { publicRoutes, routeHash } from '@clinks/contracts/public-links';
	import type { MediaScope } from '@clinks/domain/media';
	import type { CatalogDetail } from '@clinks/contracts/media-catalog';
	import type { EditorialKind } from '@clinks/contracts/media-editorial';
	import { useMediaLanguage } from '#lib/features/media/public-language';
	import MediaDuration from './MediaDuration.svelte';
	import MediaLanguage from '#lib/components/media/MediaLanguage.svelte';
	import { publicMediaRepository } from '#lib/composition/media/catalog';
	import { type CatalogRepo } from '#lib/data/media/catalog';
	import MediaPlayer from './MediaPlayer.svelte';
	let { tenantId, scope, kind, id }: { tenantId: string; scope: MediaScope; kind: EditorialKind; id: string } =
		$props();
	const lang = useMediaLanguage(),
		t = lang.t;
	let original = $state<CatalogDetail | null>(null),
		repo: CatalogRepo,
		error = $state(false),
		active = $state<'full' | 'trailer' | null>(null);
	async function load() {
		active = null;
		original = null;
		error = false;
		try {
			repo = await publicMediaRepository(tenantId, scope);
			original = await repo.detail(kind, id);
		} catch {
			error = true;
		}
	}
	onMount(() => {
		void load();
	});
	async function allowed(video: string) {
		const fresh = await repo.detail(kind, id);
		return active === 'trailer'
			? fresh.trailer?.versionId === video
			: fresh.free && fresh.clips.some((c) => c.versionId === video);
	}
	const detail = $derived(original && lang.localize(original));
</script>

<svelte:head>
	<title>{detail?.title ?? t('ui.ws.videos.library')} · CLinks</title><meta name="referrer" content="no-referrer" />
</svelte:head>
<main
	lang={lang.locale}
	class="mobile-page mx-auto grid min-w-0 max-w-5xl grid-cols-1 gap-4 px-3 py-4 wrap-anywhere sm:px-5 sm:py-6 [&_button]:min-h-11 [&_button]:h-auto [&_button]:whitespace-normal [&_button]:max-w-full [&_a]:min-h-11 [&_a]:h-auto [&_a]:max-w-full [&_a]:whitespace-normal"
>
	<header class="flex flex-wrap items-center justify-between gap-2">
		<a
			class="inline-flex w-fit items-center gap-2 text-sm underline underline-offset-4"
			href={routeHash(publicRoutes.mediaCatalog(tenantId, scope))}
		>
			<ArrowLeft aria-hidden="true" class="size-4 shrink-0" />{t('ui.ws.videos.library')}
		</a>
		<MediaLanguage />
	</header>
	{#if detail}
		{#if detail.translations || detail.clips.some((c) => c.translations) || detail.trailer?.translations}<ContentLanguage
			/>{/if}
		<article
			class="grid min-w-0 grid-cols-1 gap-3 mobile-panel rounded-(--detail-radius) border bg-card p-3 max-md:p-4 sm:p-4"
		>
			<h1 class="flex min-w-0 items-start gap-2 text-xl font-semibold leading-snug sm:text-2xl">
				{#if kind === 'playlist'}<ListVideo
						class="mt-0.5 size-5 shrink-0 text-muted-foreground"
						aria-hidden="true"
					/>{:else}<Video class="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />{/if}<span
					class="min-w-0"
				>
					{detail.title}
				</span>
			</h1>
			<p class="border-b pb-3 text-sm text-muted-foreground">
				{t('ui.ws.editorial.' + kind)} · {detail.language}
				<MediaDuration seconds={detail.durationSeconds} />
			</p>
			{#if detail.cover && !active}<img
					src={detail.cover}
					alt=""
					class="aspect-video w-full max-w-2xl rounded-xl object-cover"
				/>{/if}
			{#if detail.instructions && (kind === 'playlist' || active !== 'full')}<p class="whitespace-pre-line break-words">
					{detail.instructions}
				</p>{/if}
			{#if detail.restrictedEntries > 0}<p>
					{t('ui.ws.videos.restricted_entries', { count: detail.restrictedEntries })}
				</p>{/if}
			<div class="flex flex-wrap gap-2 empty:hidden max-md:[&_button]:flex-auto">
				{#if detail.free && detail.clips.length && active !== 'full'}<Button
						onclick={() => {
							active = 'full';
						}}
					>
						<CirclePlay class="size-4 shrink-0" aria-hidden="true" />{t('ui.ws.videos.play')}
					</Button>{/if}
				{#if detail.trailer && active !== 'trailer'}<Button
						variant="outline"
						onclick={() => {
							active = 'trailer';
						}}
					>
						{t('ui.ws.videos.trailer')}
					</Button>{/if}
			</div>
			{#if !detail.free}<p class="flex items-start gap-2 text-sm">
					<LockKeyhole class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{t(
						'ui.ws.videos.locked',
					)}
				</p>
				<a
					class="inline-flex w-fit items-center gap-2 text-sm underline underline-offset-4"
					href={routeHash(publicRoutes.mediaViewer(tenantId, scope))}
				>
					{t('ui.ws.videos.account')}
				</a>{/if}
			{#if active}{#key active}
					<MediaPlayer
						playlist={{
							context: {
								tenantId,
								scope,
								...(kind === 'playlist' && active === 'full' ? { playlistVersionId: id } : {}),
							},
							clips: (active === 'trailer' && detail.trailer ? [detail.trailer] : detail.clips).map((c) =>
								lang.localize(c),
							),
							canPreviewDemo: allowed,
						}}
						{t}
						showTitle={kind === 'playlist'}
					/>
				{/key}{/if}
		</article>{:else if error}<p role="alert">{t('ui.ws.videos.unavailable')}</p>
		<Button variant="outline" onclick={load}>{t('ui.ws.media.reload')}</Button>{:else}<p role="status">
			{t('ui.loading')}
		</p>{/if}
</main>
