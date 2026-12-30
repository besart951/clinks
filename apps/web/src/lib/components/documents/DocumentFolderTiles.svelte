<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';

	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import PenLine from '@lucide/svelte/icons/pen-line';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import FolderDeviceItems from '#lib/components/documents/FolderDeviceItems.svelte';
	import FolderMoveMenu from '#lib/components/documents/FolderMoveMenu.svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { useWorkspace } from '#lib/workspace.svelte';
	import Folder from '@lucide/svelte/icons/folder';
	import type { FolderId } from '@clinks/domain/ids';
	import type { Folder as FolderRecord } from '@clinks/domain/documents';
	import type { DocumentsModel } from '#lib/features/documents/documents.svelte';
	import { carriesItem, readItem, startItemDrag } from '#lib/features/documents/drag-item';
	import { formatStorage } from '#lib/features/documents/size';
	let {
		model,
		rename,
		remove,
	}: {
		model: Pick<DocumentsModel, 'browser' | 'data' | 'dropInto' | 'folders' | 'offline' | 'preferences'>;
		rename: (folder: FolderRecord) => void;
		remove: (folder: FolderRecord) => void;
	} = $props();
	const workspace = useWorkspace();
	const listId = $props.id();
	const many = $derived(model.browser.tiles.length > 3);
	let expanded = $state(false);
	const canWrite = $derived(workspace.session.can('documents.write'));
	/** The folder tile a dragged file or folder is over. */
	let overTile = $state<FolderId | null>(null);

	function allowTile(event: DragEvent, folder: FolderRecord) {
		if (!canWrite || !carriesItem(event)) return;
		event.preventDefault();
		event.stopPropagation();
		overTile = folder.id;
	}

	function dropOnTile(event: DragEvent, folder: FolderRecord) {
		const item = readItem(event);
		overTile = null;
		if (!item) return;
		event.preventDefault();
		event.stopPropagation();
		void model.dropInto(item, folder.id);
	}
</script>

{#if model.browser.tiles.length > 0}
	<h2 class="text-sm font-semibold">
		<span class="{many ? 'hidden lg:flex' : 'flex'} items-center gap-2">
			<Folder class="size-4 shrink-0" aria-hidden="true" />{workspace.t('ui.ws.documents.folders_heading')}
		</span>
		{#if many}
			<button
				type="button"
				class="bg-card hover:bg-accent flex min-h-11 w-full items-center gap-2 rounded-[var(--detail-radius)] border px-3 text-start lg:hidden"
				aria-expanded={expanded}
				aria-controls={listId}
				onclick={() => (expanded = !expanded)}
			>
				<Folder class="size-4 shrink-0" aria-hidden="true" />
				<span>{workspace.t('ui.ws.documents.folders_heading')} ({model.browser.tiles.length})</span>
				<ChevronDown aria-hidden="true" class="ms-auto size-4 {expanded ? 'rotate-180' : ''}" />
			</button>
		{/if}
	</h2>
	<!-- As many tiles per row as fit their own minimum width, whatever stands beside the list. -->
	<ul
		id={listId}
		class="{many && !expanded
			? 'hidden lg:grid'
			: 'grid'} min-w-0 grid-cols-[repeat(auto-fill,minmax(min(13rem,100%),1fr))] gap-1.5 lg:gap-3"
	>
		{#each model.browser.tiles as folder (folder.id)}
			{@const usage = model.data.usage.byFolder.get(folder.id) ?? { files: 0, bytes: 0 }}
			<li
				class="bg-card hover:border-primary/40 flex min-w-0 items-center gap-2 rounded-[var(--detail-radius)] border px-2 py-1 transition-colors lg:gap-3 lg:p-3 {overTile ===
				folder.id
					? 'bg-primary/10 ring-primary/40 ring-1'
					: ''}"
				draggable={canWrite}
				ondragstart={(event) => startItemDrag(event, { kind: 'folder', id: folder.id })}
				ondragover={(event) => allowTile(event, folder)}
				ondragleave={() => (overTile = null)}
				ondrop={(event) => dropOnTile(event, folder)}
			>
				<span
					class="grid size-8 shrink-0 place-items-center lg:size-10 rounded-xl border border-amber-500/20 bg-amber-500/10 text-amber-500"
				>
					<Folder class="size-5" aria-hidden="true" />
				</span>
				<button
					title={folder.name}
					class="min-h-11 min-w-0 flex-1 text-left"
					onclick={() => model.browser.open(folder.id)}
				>
					<span class="block text-sm font-medium wrap-anywhere lg:truncate">{folder.name}</span>
					<span class="text-muted-foreground block truncate text-xs tabular-nums">
						{[
							usage.files === 1
								? workspace.t('ui.ws.documents.file_count_one')
								: workspace.t('ui.ws.documents.file_count', { count: usage.files }),
							...(usage.bytes > 0 ? [formatStorage(usage.bytes, (value) => workspace.i18n.number(value))] : []),
						].join(' · ')}
					</span>
				</button>
				{#if canWrite}
					<DropdownMenu.Root>
						<DropdownMenu.Trigger>
							{#snippet child({ props })}<Button
									{...props}
									variant="ghost"
									size="icon-xs"
									class="max-lg:size-10 pointer-coarse:size-11"
									aria-label={workspace.t('ui.ws.documents.folder_actions', { name: folder.name })}
								>
									<Ellipsis class="size-4" />
								</Button>{/snippet}
						</DropdownMenu.Trigger>
						<DropdownMenu.Content align="end" class="w-52">
							<DropdownMenu.Item onclick={() => rename(folder)}>
								<PenLine />{workspace.t('ui.ws.documents.rename')}
							</DropdownMenu.Item>
							<FolderMoveMenu {model} {folder} />
							<FolderDeviceItems {model} {folder} />
							<DropdownMenu.Separator />
							<DropdownMenu.Item variant="destructive" onclick={() => remove(folder)}>
								<Trash2 />{workspace.t('ui.ws.delete')}
							</DropdownMenu.Item>
						</DropdownMenu.Content>
					</DropdownMenu.Root>
				{/if}
			</li>
		{/each}
	</ul>
{/if}
