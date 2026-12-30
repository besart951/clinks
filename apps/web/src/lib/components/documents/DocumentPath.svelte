<script lang="ts">
	import type { FolderId } from '@clinks/domain/ids';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { carriesItem, readItem } from '#lib/features/documents/drag-item';
	import { shortcutLabels } from '#lib/features/documents/document-browser.svelte';
	import type { DocumentsModel } from '#lib/features/documents/documents.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { model }: { model: Pick<DocumentsModel, 'browser' | 'dropInto'> } = $props();
	const workspace = useWorkspace();
	const canWrite = $derived(workspace.session.can('documents.write'));
	/** The path step a dragged file or folder is over. */
	let overCrumb = $state<string | null>(null);
	function allowCrumb(event: DragEvent, target: string) {
		if (!canWrite || !carriesItem(event)) return;
		event.preventDefault();
		overCrumb = target;
	}
	function dropOnCrumb(event: DragEvent, folderId: FolderId | null) {
		const item = readItem(event);
		overCrumb = null;
		if (!canWrite || !item) return;
		event.preventDefault();
		void model.dropInto(item, folderId);
	}
</script>

<nav
	aria-label={workspace.t('ui.ws.documents.path')}
	class="flex min-w-0 flex-wrap items-center gap-1 text-sm max-md:[&>button]:min-h-11 max-md:[&>button]:min-w-11"
>
	<!-- Each step of the path takes dropped files and folders, to move them up quickly. -->
	<button
		class="rounded px-1 hover:underline {model.browser.folderId === null && !model.browser.shortcut
			? 'font-semibold'
			: ''} {overCrumb === 'root' ? 'bg-primary/10 ring-primary/40 ring-1' : ''}"
		onclick={() => model.browser.open(null)}
		ondragover={(event) => allowCrumb(event, 'root')}
		ondragleave={() => (overCrumb = null)}
		ondrop={(event) => dropOnCrumb(event, null)}
	>
		{workspace.t('ui.ws.documents.all_files')}
	</button>
	{#if model.browser.shortcut}
		<ChevronRight class="text-muted-foreground size-3.5" aria-hidden="true" />
		<span class="px-1 font-semibold" aria-current="page">
			{workspace.t(shortcutLabels[model.browser.shortcut])}
		</span>
	{/if}
	{#each model.browser.path as folder (folder.id)}
		<ChevronRight class="text-muted-foreground size-3.5" />
		<button
			class="min-w-0 max-w-full rounded px-1 text-start wrap-anywhere hover:underline {folder.id ===
			model.browser.folderId
				? 'font-semibold'
				: ''} {overCrumb === folder.id ? 'bg-primary/10 ring-primary/40 ring-1' : ''}"
			onclick={() => model.browser.open(folder.id)}
			ondragover={(event) => allowCrumb(event, folder.id)}
			ondragleave={() => (overCrumb = null)}
			ondrop={(event) => dropOnCrumb(event, folder.id)}
		>
			{folder.name}
		</button>
	{/each}
</nav>
