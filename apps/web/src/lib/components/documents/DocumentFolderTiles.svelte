<script lang="ts">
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
	import type { Folder as FolderRecord } from '@clinks/domain/types';
	import type { DocumentsModel } from '#lib/features/documents/documents.svelte';
	import { carriesItem, readItem, startItemDrag } from '#lib/features/documents/drag-item';
	let {
		model,
		rename,
		remove,
	}: { model: DocumentsModel; rename: (folder: FolderRecord) => void; remove: (folder: FolderRecord) => void } =
		$props();
	const workspace = useWorkspace();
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

{#if !model.search && model.children.length > 0}
	<!-- As many tiles per row as fit their own minimum width, whatever stands beside the list. -->
	<ul class="grid grid-cols-[repeat(auto-fill,minmax(min(11rem,100%),1fr))] gap-3">
		{#each model.children as folder (folder.id)}
			<li
				class="hover:bg-muted/60 flex items-center gap-3 rounded-xl border p-3 {overTile === folder.id
					? 'bg-primary/10 ring-primary/40 ring-1'
					: ''}"
				draggable={canWrite}
				ondragstart={(event) => startItemDrag(event, { kind: 'folder', id: folder.id })}
				ondragover={(event) => allowTile(event, folder)}
				ondragleave={() => (overTile = null)}
				ondrop={(event) => dropOnTile(event, folder)}
			>
				<Folder class="size-5 text-amber-500" />
				<button class="min-w-0 flex-1 text-left" onclick={() => model.open(folder.id)}>
					<span class="block truncate text-sm font-medium">{folder.name}</span>
					<span class="text-muted-foreground text-xs">
						{model.count(folder.id) === 1
							? workspace.t('ui.ws.documents.file_count_one')
							: workspace.t('ui.ws.documents.file_count', { count: model.count(folder.id) })}
					</span>
				</button>
				{#if canWrite}
					<DropdownMenu.Root>
						<DropdownMenu.Trigger>
							{#snippet child({ props })}<Button
									{...props}
									variant="ghost"
									size="icon-xs"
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
