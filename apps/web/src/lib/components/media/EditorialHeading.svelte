<script lang="ts">
	import { mediaLocale } from '@clinks/contracts/media-editorial';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import { onMount, tick } from 'svelte';
	import type { EditorialCopy } from '#lib/features/media/editorial-copy.svelte';
	import type { EditorialEntry } from '#lib/features/media/editorial-entry';
	let { copy, entry, published }: { copy: EditorialCopy; entry: EditorialEntry; published: boolean } = $props();
	const workspace = useWorkspace();
	const creating = $derived(entry.kind === 'playlist' && !entry.record);
	const names = $derived(new Intl.DisplayNames([workspace.i18n.locale], { type: 'language' }));
	const uid = $props.id();
	function focus() {
		document.getElementById(uid)?.focus();
	}
	onMount(() => {
		if (creating) focus();
	});
</script>

<div class="grid min-w-0 gap-2 p-4 pb-2">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<label for={uid} class="text-sm font-semibold">
			{workspace.t(creating ? 'ui.ws.studio.first' : 'ui.ws.editorial.' + entry.kind)}
		</label>
		<span class="text-xs text-muted-foreground">
			{workspace.t(
				entry.record?.blocked
					? 'ui.ws.editorial.blocked'
					: published
						? 'ui.ws.editorial.published_state'
						: 'ui.ws.editorial.draft_state',
			)}
		</span>
	</div>
	<Textarea
		id={uid}
		rows={1}
		class="h-auto min-h-10 w-full field-sizing-content resize-none text-lg font-semibold leading-snug md:text-lg scroll-mt-24"
		value={copy.text.title}
		oninput={(e) => copy.update({ title: e.currentTarget.value.replace(/[\r\n]+/g, ' ') })}
		onkeydown={(e) => {
			if (e.key === 'Enter' && !e.isComposing) {
				e.preventDefault();
				if (creating) e.currentTarget.form?.requestSubmit();
			}
		}}
		aria-label={workspace.t('ui.ws.editorial.title')}
		placeholder={workspace.t(
			entry.kind === 'playlist' ? 'ui.ws.studio.playlist_title' : 'ui.ws.editorial.title_placeholder',
		)}
		required={copy.original}
		maxlength={240}
	/>
	<div
		class="flex min-w-0 flex-wrap items-center gap-1"
		role="group"
		aria-label={workspace.t('ui.ws.studio.content_language')}
	>
		{#each mediaLocale.options as code (code)}
			<button
				type="button"
				class="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground hover:bg-muted aria-pressed:bg-primary/10 aria-pressed:text-primary"
				aria-pressed={copy.locale === code}
				onclick={async () => {
					copy.choose(code, creating);
					await tick();
					focus();
				}}
			>
				{names.of(code)}{#if code === copy.primary}<span aria-hidden="true">
						· {workspace.t('ui.ws.studio.original')}
					</span>{/if}
			</button>
		{/each}
	</div>
	{#if creating || !copy.original}<p class="text-xs text-muted-foreground">
			{workspace.t(copy.original ? 'ui.ws.studio.first_help' : 'ui.ws.studio.fallback', {
				language: names.of(copy.primary) ?? copy.primary,
			})}
		</p>{/if}
</div>
