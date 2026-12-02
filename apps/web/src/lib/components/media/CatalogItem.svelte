<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { publicRoutes, routeHash } from '@clinks/contracts/public-links';
	import type { MediaScope } from '@clinks/domain/media';
	import type { CatalogDetail } from '@clinks/contracts/media-catalog';
	import type { EditorialKind } from '@clinks/contracts/media-editorial';
	import { PublicBookingLocale } from '#lib/features/booking/public-locale.svelte';
	import { publicMediaRepository, type CatalogRepo } from '#lib/data/media-catalog';
	import MediaPlayer from './MediaPlayer.svelte';
	let { tenantId, scope, kind, id }: { tenantId: string; scope: MediaScope; kind: EditorialKind; id: string } =
		$props();
	const lang = new PublicBookingLocale(),
		t = lang.t;
	let detail = $state<CatalogDetail | null>(null),
		repo: CatalogRepo,
		error = $state(false),
		active = $state<'full' | 'trailer' | null>(null);
	async function load() {
		active = null;
		detail = null;
		error = false;
		try {
			repo = await publicMediaRepository(tenantId, scope);
			detail = await repo.detail(kind, id);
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
</script>

<svelte:head>
	<title>{detail?.title ?? t('ui.ws.videos.library')} · CLinks</title><meta name="referrer" content="no-referrer" />
</svelte:head>
<main class="mx-auto grid min-w-0 max-w-3xl gap-4 px-4 py-8">
	<a class="w-fit underline" href={routeHash(publicRoutes.mediaCatalog(tenantId, scope))}>
		{t('ui.ws.videos.library')}
	</a>
	{#if detail}
		<h1 class="break-words text-3xl font-semibold">{detail.title}</h1>
		<p class="text-sm text-muted-foreground">
			{t('ui.ws.editorial.' + kind)} · {detail.language} · {Math.ceil(detail.durationSeconds / 60)} min
		</p>
		{#if detail.instructions && (kind === 'playlist' || active !== 'full')}<p class="whitespace-pre-line break-words">
				{detail.instructions}
			</p>{/if}
		{#if detail.restrictedEntries > 0}<p>
				{t('ui.ws.videos.restricted_entries', { count: detail.restrictedEntries })}
			</p>{/if}
		<div class="flex flex-wrap gap-2 empty:hidden">
			{#if detail.free && detail.clips.length && active !== 'full'}<Button
					onclick={() => {
						active = 'full';
					}}
				>
					{t('ui.ws.videos.play')}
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
		{#if !detail.free}<p>{t('ui.ws.videos.locked')}</p>
			<a class="w-fit underline" href={routeHash(publicRoutes.mediaViewer(tenantId, scope))}>
				{t('ui.ws.videos.account')}
			</a>{/if}
		{#if active}{#key active}
				<MediaPlayer
					context={{ tenantId, scope, ...(kind === 'playlist' && active === 'full' ? { playlistVersionId: id } : {}) }}
					clips={active === 'trailer' && detail.trailer ? [detail.trailer] : detail.clips}
					{t}
					canPreviewDemo={allowed}
					showTitle={kind === 'playlist'}
				/>
			{/key}{/if}
	{:else if error}<p role="alert">{t('ui.ws.videos.unavailable')}</p>
		<Button variant="outline" onclick={load}>{t('ui.ws.media.reload')}</Button>{:else}<p role="status">
			{t('ui.loading')}
		</p>{/if}
</main>
