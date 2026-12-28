<script lang="ts">
	import Files from '@lucide/svelte/icons/files';

	import DocumentTransfers from '#lib/components/documents/DocumentTransfers.svelte';
	import DocumentFiles from '#lib/components/documents/DocumentFiles.svelte';
	import DocumentFolderTiles from '#lib/components/documents/DocumentFolderTiles.svelte';
	import DocumentStorage from '#lib/components/documents/DocumentStorage.svelte';
	import { documentKinds } from '#lib/features/documents/documents.svelte';
	import Link2 from '@lucide/svelte/icons/link-2';
	import CloudUpload from '@lucide/svelte/icons/cloud-upload';
	import { onMount } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import FolderPlus from '@lucide/svelte/icons/folder-plus';
	import Upload from '@lucide/svelte/icons/upload';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { Button } from '@clinks/ui/components/ui/button';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import RowActions from '#lib/components/common/RowActions.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import SearchInput from '#lib/components/common/SearchInput.svelte';
	import ConfirmDialog, { type ConfirmRequest } from '#lib/components/common/ConfirmDialog.svelte';
	import ModuleGate from '#lib/components/shell/ModuleGate.svelte';
	import { DocumentsModel } from '#lib/features/documents/documents.svelte';
	import ViewToggle, { type ListView } from '#lib/components/common/ViewToggle.svelte';
	import ShareDialog from '#lib/components/documents/ShareDialog.svelte';
	import ScanDialog from '#lib/components/documents/ScanDialog.svelte';
	import SharedFilesDialog from '#lib/components/documents/SharedFilesDialog.svelte';
	import ScanLine from '@lucide/svelte/icons/scan-line';
	import { page } from '$app/state';
	import { routeQuery, setQuery } from '#lib/navigation';
	import Pin from '@lucide/svelte/icons/pin';
	import Clock from '@lucide/svelte/icons/clock';
	import { documentList } from '#lib/features/documents/document-list.svelte';
	import { combineKeys, commandKeys } from '#lib/features/shell/page-keys';
	import { printKey } from '#lib/features/list/list-model.svelte';
	import FolderTree, { type FolderTreeActions } from '#lib/components/documents/FolderTree.svelte';
	import { carriesFiles, carriesItem, readItem } from '#lib/features/documents/drag-item';
	import DocumentPreviewDialog from '#lib/components/documents/DocumentPreviewDialog.svelte';
	import DocumentLinkDialog from '#lib/components/documents/DocumentLinkDialog.svelte';
	import DocumentVersionsDialog from '#lib/components/documents/DocumentVersionsDialog.svelte';
	import NameDialog from '#lib/components/common/NameDialog.svelte';
	import type { Folder as FolderRecord, StoredDocument } from '@clinks/domain/documents';
	import type { FolderId } from '@clinks/domain/ids';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new DocumentsModel(workspace);
	const shortcuts = [
		{ key: 'recent', label: 'ui.ws.documents.recent', icon: Clock },
		{ key: 'linked', label: 'ui.ws.documents.linked_contacts', icon: Link2 },
	] as const;
	const heading = 'text-muted-foreground px-1 text-xs font-semibold tracking-wider uppercase';
	const quick =
		'hover:bg-muted flex min-h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm aria-[current]:bg-primary/10 aria-[current]:font-medium';
	const canWrite = $derived(workspace.session.can('documents.write'));
	let previewDialog: DocumentPreviewDialog;
	let versionsDialog: DocumentVersionsDialog;
	let linkDialog: DocumentLinkDialog;
	let nameDialog: NameDialog;
	async function showPreview(doc: StoredDocument) {
		model.opened(doc);
		await previewDialog.show(() => workspace.documentFiles.preview(doc));
	}
	const list = documentList(workspace, model, {
		preview: showPreview,
		versions: (document) => versionsDialog.show(document),
		rename: (document) =>
			nameDialog.ask(workspace.t('ui.ws.documents.rename'), document.name, (name) => model.rename(document, name)),
		link: (document) => linkDialog.show(document),
		share: (document) => (sharing = document),
	});
	let sharing = $state<StoredDocument | null>(null);
	let scanning = $state(false);
	/** Files another app shared into CLinks, waiting for a folder. */
	let shared = $state<File[]>([]);
	list.layout = model.view === 'cards' ? 'tiles' : 'rows';
	function setView(view: ListView) {
		model.setView(view);
		list.layout = view === 'cards' ? 'tiles' : 'rows';
	}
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
		if (!item) return;
		event.preventDefault();
		void model.dropInto(item, folderId);
	}
	let confirm = $state<ConfirmRequest | null>(null);
	let dragging = $state(false);
	let fileInput = $state<HTMLInputElement | null>(null);

	let takingInbox = false;
	async function checkInbox() {
		if (takingInbox) return;
		takingInbox = true;
		try {
			const files = await workspace.platform.inbox.take(workspace.t('ui.ws.documents.unnamed_file'));
			if (files.length > 0) shared = [...shared, ...files];
			if (routeQuery(page.url).get('shared') === '1') void setQuery(page.url, { shared: null });
		} finally {
			takingInbox = false;
		}
	}

	onMount(() => {
		const stop = model.resource.connect();
		const stopUsage = model.capacity.connect();
		const stopShortcut = workspace.registerNewAction(() => canWrite && fileInput?.click());
		// Opened by «Teilen → CLinks» (manifest share_target) or returning focus with pending shares.
		void checkInbox();
		window.addEventListener('focus', checkInbox);
		const stopKeys = workspace.registerPageKeys(
			combineKeys(
				list,
				commandKeys([
					{
						key: 'Backspace',
						shown: printKey('Backspace', (key) => workspace.t(key)),
						label: workspace.t('ui.ws.documents.parent_folder'),
						when: () => model.folderId !== null,
						run: () => model.open(model.path.at(-2)?.id ?? null),
					},
				]),
			),
		);
		return () => {
			window.removeEventListener('focus', checkInbox);
			stop();
			stopUsage();
			stopShortcut();
			stopKeys();
		};
	});

	let tree = $state<FolderTree>();
	/** Wide screens name the new folder right in the tree; without the tree (narrow screens) a dialog asks. */
	const showsTree = new MediaQuery('min-width: 64rem');

	function newFolder() {
		if (tree && showsTree.current) tree.startCreate(model.folderId);
		else
			nameDialog.ask(workspace.t('ui.ws.documents.new_folder'), '', (name) => model.createFolder(name, model.folderId));
	}

	const treeActions: FolderTreeActions = {
		remove: (folder) => deleteFolder(folder),
	};
	function deleteFolder(folder: FolderRecord) {
		confirm = {
			title: workspace.t('ui.ws.documents.delete_folder_title', { name: folder.name }),
			description: workspace.t('ui.ws.documents.delete_folder_text'),
			confirmLabel: workspace.t('ui.ws.delete'),
			destructive: true,
			onConfirm: () => model.deleteFolder(folder),
		};
	}

	function drop(event: DragEvent) {
		if (!carriesFiles(event)) return;
		event.preventDefault();
		dragging = false;
		if (canWrite) void model.upload(event.dataTransfer?.files ?? null);
	}
</script>

<svelte:head><title>{workspace.t('ui.ws.module.documents')} · CLinks</title></svelte:head>

<ModuleGate permission="documents.read">
	<PageHeader title={workspace.t('ui.ws.module.documents')} about={workspace.t('ui.ws.documents.description')}>
		{#snippet actions()}
			{#if canWrite}
				<!-- On a phone «Hochladen» stands alone; a new folder and the scan wait behind «⋯». -->
				<Button class="max-sm:hidden" variant="outline" onclick={newFolder}>
					<FolderPlus class="size-4" />{workspace.t('ui.ws.documents.new_folder')}
				</Button>
				<Button class="max-sm:hidden" variant="outline" onclick={() => (scanning = true)}>
					<ScanLine class="size-4" />{workspace.t('ui.ws.documents.scan')}
				</Button>
				<div class="sm:hidden">
					<RowActions
						label={workspace.t('ui.ws.more_actions')}
						actions={[
							{ label: workspace.t('ui.ws.documents.new_folder'), icon: FolderPlus, onselect: newFolder },
							{ label: workspace.t('ui.ws.documents.scan'), icon: ScanLine, onselect: () => (scanning = true) },
						]}
					/>
				</div>
				<Button onclick={() => fileInput?.click()} disabled={model.uploading}>
					<Upload class="size-4" />{workspace.t('ui.ws.documents.upload')}
				</Button>
				<input
					bind:this={fileInput}
					type="file"
					multiple
					hidden
					onchange={(event) => {
						void model.upload(Array.from(event.currentTarget.files ?? []));
						event.currentTarget.value = '';
					}}
				/>
			{/if}
		{/snippet}
	</PageHeader>

	<DocumentTransfers uploads={model.uploads} />
	<AsyncView resource={model.resource}>
		<div class="grid min-w-0 grid-cols-1 items-start gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
			<aside class="hidden min-w-0 grid-cols-1 gap-4 lg:sticky lg:top-4 lg:grid">
				<div class="bg-card grid min-w-0 grid-cols-1 gap-4 rounded-xl border p-2.5">
					<nav aria-labelledby="docs-quick">
						<h2 id="docs-quick" class="{heading} pb-1.5">{workspace.t('ui.ws.documents.quick_access')}</h2>
						{#each shortcuts as entry (entry.key)}
							{@const count = entry.key === 'recent' ? model.recentFiles.length : model.linkedFiles.length}
							<button
								type="button"
								class={quick}
								aria-current={model.shortcut === entry.key ? 'true' : undefined}
								onclick={() => model.show(entry.key)}
							>
								<entry.icon class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
								<span class="min-w-0 flex-1 truncate">{workspace.t(entry.label)}</span>
								<span class="text-muted-foreground text-[11px] tabular-nums">{count}</span>
							</button>
						{/each}
						{#each model.pinnedFolders as folder (folder.id)}
							<button
								type="button"
								class={quick}
								aria-current={!model.shortcut && model.folderId === folder.id ? 'true' : undefined}
								title={workspace.t('ui.ws.documents.pinned')}
								onclick={() => model.open(folder.id)}
							>
								<Pin class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
								<span class="min-w-0 flex-1 truncate">{folder.name}</span>
							</button>
						{/each}
					</nav>
					<div class="border-t pt-3">
						<h2 class="{heading} pb-1.5">{workspace.t('ui.ws.documents.folder_structure')}</h2>
						<FolderTree bind:this={tree} {model} actions={treeActions} />
					</div>
				</div>
				<DocumentStorage {model} />
			</aside>
			<div class="grid min-w-0 grid-cols-1 gap-4">
				<div class="bg-card grid min-w-0 grid-cols-1 gap-3 rounded-xl border p-3 sm:p-3.5">
					<div class="flex flex-wrap items-center gap-2">
						<nav
							aria-label={workspace.t('ui.ws.documents.path')}
							class="flex min-w-0 flex-wrap items-center gap-1 text-sm max-md:[&>button]:min-h-11 max-md:[&>button]:min-w-11"
						>
							<!-- Each step of the path takes dropped files and folders, to move them up quickly. -->
							<button
								class="rounded px-1 hover:underline {model.folderId === null && !model.shortcut
									? 'font-semibold'
									: ''} {overCrumb === 'root' ? 'bg-primary/10 ring-primary/40 ring-1' : ''}"
								onclick={() => model.open(null)}
								ondragover={(event) => allowCrumb(event, 'root')}
								ondragleave={() => (overCrumb = null)}
								ondrop={(event) => dropOnCrumb(event, null)}
							>
								{workspace.t('ui.ws.documents.all_files')}
							</button>
							{#if model.shortcut}
								<ChevronRight class="text-muted-foreground size-3.5" aria-hidden="true" />
								<span class="px-1 font-semibold" aria-current="page">
									{workspace.t(shortcuts.find((entry) => entry.key === model.shortcut)!.label)}
								</span>
							{/if}
							{#each model.path as folder (folder.id)}
								<ChevronRight class="text-muted-foreground size-3.5" />
								<button
									class="min-w-0 max-w-full rounded px-1 text-start wrap-anywhere hover:underline {folder.id ===
									model.folderId
										? 'font-semibold'
										: ''} {overCrumb === folder.id ? 'bg-primary/10 ring-primary/40 ring-1' : ''}"
									onclick={() => model.open(folder.id)}
									ondragover={(event) => allowCrumb(event, folder.id)}
									ondragleave={() => (overCrumb = null)}
									ondrop={(event) => dropOnCrumb(event, folder.id)}
								>
									{folder.name}
								</button>
							{/each}
						</nav>
						<div class="flex-1"></div>
						<SearchInput
							bind:value={model.search}
							label={workspace.t('ui.ws.documents.search')}
							class="w-full sm:w-64"
						/>
						<ViewToggle view={model.view} onchange={setView} />
					</div>
					<div class="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
						<div class="flex flex-wrap gap-1.5" role="group" aria-label={workspace.t('ui.ws.documents.type_filter')}>
							{#each documentKinds as kind (kind)}
								<button
									type="button"
									class="bg-muted text-muted-foreground hover:text-foreground aria-pressed:border-primary/40 aria-pressed:bg-primary/10 aria-pressed:text-foreground min-h-7 rounded-lg border border-transparent px-2.5 text-xs font-medium pointer-coarse:min-h-11"
									aria-pressed={model.kind === kind}
									onclick={() => (model.kind = kind)}
								>
									{workspace.t(`ui.ws.documents.type_${kind}`)}
								</button>
							{/each}
						</div>
						<p class="text-muted-foreground text-xs tabular-nums" aria-live="polite">
							{workspace.t('ui.ws.documents.summary', {
								folders: model.tiles.length,
								files:
									model.files.length === 1
										? workspace.t('ui.ws.documents.file_count_one')
										: workspace.t('ui.ws.documents.file_count', { count: model.files.length }),
							})}
						</p>
					</div>
				</div>

				<section
					class="space-y-4 rounded-xl {dragging ? 'ring-primary ring-2 ring-offset-4' : ''}"
					aria-label={workspace.t('ui.ws.documents.drop_zone')}
					ondragover={(event) => {
						if (!canWrite || !carriesFiles(event)) return;
						event.preventDefault();
						dragging = true;
					}}
					ondragleave={() => (dragging = false)}
					ondrop={drop}
				>
					{#key model.folderId}
						<DocumentFolderTiles
							{model}
							rename={(folder) =>
								nameDialog.ask(workspace.t('ui.ws.documents.rename'), folder.name, (name) =>
									model.renameFolder(folder, name),
								)}
							remove={deleteFolder}
						/>
					{/key}
					<h2 class="flex items-center gap-2 text-sm font-semibold">
						<Files class="size-4 shrink-0" aria-hidden="true" />{workspace.t('ui.ws.documents.files_heading')}
					</h2>
					<DocumentFiles {model} {list} {showPreview} />
					{#if canWrite}
						<button
							type="button"
							class="group bg-card/60 hover:border-primary/50 flex w-full flex-wrap items-center gap-3 rounded-xl border border-dashed px-4 py-3.5 text-left"
							onclick={() => fileInput?.click()}
						>
							<span
								class="bg-muted text-muted-foreground group-hover:text-primary grid size-8 shrink-0 place-items-center rounded-xl"
							>
								<CloudUpload class="size-4" aria-hidden="true" />
							</span>
							<!-- Dragging is a mouse gesture: on touch the zone only offers to choose files. -->
							<span class="min-w-0 flex-1 basis-48">
								<span class="block text-sm font-medium pointer-coarse:hidden">
									{workspace.t('ui.ws.documents.drop_title')}
								</span>
								<span class="hidden text-sm font-medium pointer-coarse:block">
									{workspace.t('ui.ws.documents.choose_files')}
								</span>
								<span class="text-muted-foreground block text-xs pointer-coarse:hidden">
									{workspace.t('ui.ws.documents.drop_text')}
								</span>
							</span>
						</button>
					{/if}
				</section>
				<div class="lg:hidden"><DocumentStorage {model} /></div>
			</div>
		</div>
	</AsyncView>
</ModuleGate>

<DocumentPreviewDialog
	bind:this={previewDialog}
	current={(id) => model.resource.data?.documents.find((doc) => doc.id === id)}
	versions={(doc) => versionsDialog.show(doc)}
	remove={canWrite ? (doc) => model.remove([doc]) : undefined}
/>

<NameDialog bind:this={nameDialog} />
<DocumentLinkDialog bind:this={linkDialog} {model} />
<DocumentVersionsDialog bind:this={versionsDialog} {canWrite} oncommit={model.versionCommitted} />
<ConfirmDialog bind:request={confirm} />
<ShareDialog bind:document={sharing} />
<ScanDialog bind:open={scanning} folderId={model.folderId} />
<SharedFilesDialog bind:files={shared} {model} />
