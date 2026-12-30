<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import { actionBar } from '@clinks/ui/kit/action-bar';
	import CheckCircle from '@lucide/svelte/icons/circle-check';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { EditorialIndex } from '@clinks/contracts/media-editorial';
	import type { PlaylistDraft } from '#lib/features/media/playlist-draft.svelte';
	let { model, index, refresh }: { model: PlaylistDraft; index: EditorialIndex; refresh: () => Promise<void> } =
		$props();
	const workspace = useWorkspace();
	const t = (name: string) => workspace.t('ui.ws.physio_studio.' + name);
	const waiting = $derived(
		model.draft.entries.some((e) => e.pendingTitle && !index.sources.some((s) => s.id === e.mediaVersionId)),
	);
	const live = $derived(
		model.record?.currentVersionId &&
			!model.dirty &&
			model.record.revision === index.records.find((r) => r.id === model.id)?.revision &&
			!index.records.find((r) => r.id === model.id)?.unpublished,
	);
</script>

<div
	{@attach actionBar}
	class="border-t bg-background p-3 flex flex-wrap items-center gap-2 sticky bottom-(--mobile-nav-height) z-10 md:bottom-0"
>
	{#if model.error}<p role="alert" class="text-sm text-destructive w-full">{model.error}</p>
		{#if model.conflict}<div class="text-sm space-y-2">
				<p>{t('conflict')}</p>
				<p>{model.conflict.draft.title} · {model.conflict.draft.entries.length}</p>
				<Button variant="outline" size="sm" onclick={() => model.resolve(true)}>{t('mine')}</Button>
				<Button variant="outline" size="sm" onclick={() => model.resolve(false)}>{t('theirs')}</Button>
			</div>{:else}<Button variant="outline" size="sm" onclick={() => model.flush()}>{t('retry')}</Button>{/if}
	{:else}
		<span role="status" class="flex items-center gap-1 text-xs text-muted-foreground me-auto">
			{#if !model.dirty}<CheckCircle class="size-4" />{/if}
			{t(!model.draft.title.trim() ? 'name' : model.saving || model.dirty ? 'saving' : live ? 'live' : 'saved')}
		</span>
	{/if}
	{#if workspace.session.can('physio.media.publish')}
		<Button
			size="sm"
			class="h-auto min-h-9 whitespace-normal pointer-coarse:min-h-11 max-md:min-h-11 max-md:w-full max-md:text-sm"
			disabled={waiting ||
				!!live ||
				!!model.conflict ||
				!model.draft.title.trim() ||
				!model.draft.entries.length ||
				!!model.record?.blocked ||
				model.publishing}
			onclick={async () => {
				if (await model.publish()) await refresh();
			}}
		>
			{t('publish')}
		</Button>
	{/if}
</div>
