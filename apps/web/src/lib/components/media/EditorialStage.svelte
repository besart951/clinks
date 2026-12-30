<script lang="ts">
	import { page } from '$app/state';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { PlayerClip } from '#lib/data/media/playback';
	import type { EditorialDetails, EditorialPublished } from '@clinks/contracts/media-editorial';
	import type { EditorialEntry } from '#lib/features/media/editorial-entry';
	import MediaPlayer from './MediaPlayer.svelte';
	import CoverEditor from './CoverEditor.svelte';
	import ListVideo from '@lucide/svelte/icons/list-video';

	let {
		entry,
		draft = $bindable(),
		videos,
		mode,
	}: {
		entry: EditorialEntry;
		draft: EditorialDetails;
		videos: EditorialPublished[];
		mode: 'edit' | 'preview' | 'read';
	} = $props();
	const workspace = useWorkspace();
	const context = $derived({
		scope: entry.scope,
		tenantId: workspace.session.tenantId!,
		editing: mode === 'edit',
		preview: (id: string) => workspace.mediaEditorial.preview(entry.scope, id),
	});
	const clips = $derived.by((): PlayerClip[] => {
		if (entry.record?.blocked) return [];
		if (draft.sourceVersionId) return [{ versionId: draft.sourceVersionId, title: draft.title, cover: draft.cover }];
		return draft.entries.flatMap((row) => {
			const video = videos.find((v) => v.id === row.mediaVersionId)?.draft;
			return video?.sourceVersionId
				? [{ ...row, versionId: video.sourceVersionId, title: video.title, cover: video.cover }]
				: [];
		});
	});
	let player = $state<MediaPlayer>(),
		editor = $state<CoverEditor>();
	export function jump(i: number) {
		player?.jump(i);
	}
	export function pending() {
		return editor?.pending();
	}
</script>

<div class="grid min-w-0 grid-cols-1 gap-3">
	{#if mode === 'preview'}
		<h2 class="text-xl font-semibold wrap-anywhere">{draft.title}</h2>
		<p class="text-sm whitespace-pre-line wrap-anywhere">{draft.instructions}</p>
	{/if}
	{#if page.route.id?.endsWith('/offers')}{:else if clips.length && clips.length >= draft.entries.length}
		<MediaPlayer
			bind:this={player}
			playlist={{ context, clips }}
			t={(key) => workspace.t(key)}
			showTitle={entry.kind === 'playlist'}
		/>
	{:else if mode !== 'edit' || draft.cover || draft.entries.length || entry.record?.blocked}
		<div
			class="grid aspect-video place-content-center justify-items-center gap-3 rounded-xl bg-muted p-4 text-center text-sm text-muted-foreground"
		>
			{#if draft.cover}<img src={draft.cover} alt="" class="max-h-40 rounded-lg" />{:else}<ListVideo
					aria-hidden="true"
					class="size-8"
				/>{/if}
			{workspace.t(
				entry.record?.blocked || draft.entries.length ? 'ui.ws.editorial.unavailable' : 'ui.ws.editorial.entries_empty',
			)}
		</div>
	{/if}
	{#if mode === 'edit'}<CoverEditor
			bind:this={editor}
			bind:cover={draft.cover}
			frame={clips.length && clips.length >= draft.entries.length ? () => player!.frame() : undefined}
		/>{/if}
</div>
