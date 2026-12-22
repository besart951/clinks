<script lang="ts">
	import type { EditorialDetails, EditorialRecord, EditorialKind } from '@clinks/contracts/media-editorial';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import Video from '@lucide/svelte/icons/video';
	import ListVideo from '@lucide/svelte/icons/list-video';
	import PillSelect from '#lib/components/common/PillSelect.svelte';
	import { Badge } from '@clinks/ui/components/ui/badge';
	import Globe from '@lucide/svelte/icons/globe';
	import { languageOptions } from '#lib/features/media/languages';
	let {
		draft = $bindable(),
		kind,
		record,
		published,
	}: { draft: EditorialDetails; kind: EditorialKind; record: EditorialRecord | null; published: boolean } = $props();
	const workspace = useWorkspace();
	const languages = $derived(languageOptions(workspace.i18n.locale, draft.language));
</script>

<div class="flex min-w-0 flex-wrap items-center justify-between gap-x-3 px-3 pt-3">
	<div class="order-2 text-muted-foreground flex min-w-0 flex-wrap items-center gap-1.5 ps-1.5 text-xs">
		{#if kind === 'playlist'}<ListVideo aria-hidden="true" class="size-4 shrink-0" />{:else}<Video
				aria-hidden="true"
				class="size-4 shrink-0"
			/>{/if}<span class="font-medium">{workspace.t('ui.ws.editorial.' + kind)}</span>
		{#if record?.blocked}<Badge variant="destructive">{workspace.t('ui.ws.editorial.blocked')}</Badge>
		{:else}<span aria-hidden="true">·</span>
			{#if published}<span class="bg-success size-1.5 rounded-full" aria-hidden="true"></span>{/if}
			{workspace.t(published ? 'ui.ws.editorial.published_state' : 'ui.ws.editorial.draft_state')}{/if}
	</div>
	<div class="flex min-w-0 flex-1 basis-72 flex-wrap items-center gap-2">
		<div class="min-w-0 flex-1 basis-56">
			<Textarea
				rows={1}
				class="h-auto min-h-9 w-full field-sizing-content resize-none border-transparent bg-transparent px-1.5 py-1 text-lg font-semibold leading-snug shadow-none hover:border-input focus-visible:border-ring md:text-lg dark:bg-transparent"
				value={draft.title}
				oninput={(e) => {
					draft.title = e.currentTarget.value.replace(/[\r\n]+/g, ' ');
				}}
				onkeydown={(e) => {
					if (e.key === 'Enter' && !e.isComposing) e.preventDefault();
				}}
				aria-label={workspace.t('ui.ws.editorial.title')}
				placeholder={workspace.t('ui.ws.editorial.title_placeholder')}
				required
				maxlength={240}
			/>
		</div>
		<PillSelect
			label={workspace.t('ui.ws.editorial.language')}
			icon={Globe}
			bind:value={draft.language}
			options={languages}
		/>
	</div>
</div>
