<script lang="ts">
	import FileText from '@lucide/svelte/icons/file-text';
	import FileImage from '@lucide/svelte/icons/file-image';
	import Lock from '@lucide/svelte/icons/lock';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import CloudCheck from '@lucide/svelte/icons/cloud-check';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import type { DocumentSortKey } from '#lib/features/documents/document-sort';
	import DocumentPicture from '#lib/components/documents/DocumentPicture.svelte';
	import DocumentPane from '#lib/components/documents/DocumentPane.svelte';
	import SelectableList from '#lib/components/list/SelectableList.svelte';
	import ListBar from '#lib/components/list/ListBar.svelte';
	import { formatBytes } from '#lib/features/documents/size';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { StoredDocument } from '@clinks/domain/documents';
	import type { DocumentsModel } from '#lib/features/documents/documents.svelte';
	import type { documentList } from '#lib/features/documents/document-list.svelte';
	let {
		model,
		list,
		showPreview,
	}: {
		model: Pick<DocumentsModel, 'browser' | 'data' | 'downloads' | 'offline' | 'preferences'>;
		list: ReturnType<typeof documentList>;
		showPreview: (doc: StoredDocument) => void;
	} = $props();
	const workspace = useWorkspace();
	const canWrite = $derived(workspace.session.can('documents.write'));
	/** The one marked file, shown beside the list on wide screens. */
	const marked = $derived(list.many ? null : (list.selected[0] ?? null));
	/** Columns by the list's own width: name and size always, linked contacts from 36rem, the date from 48rem. */
	const columns =
		'grid-cols-[minmax(0,1fr)_5rem] @xl:grid-cols-[minmax(0,1fr)_12rem_5rem] @3xl:grid-cols-[minmax(0,1fr)_12rem_5rem_7rem]';
	function linkedContacts(document: StoredDocument) {
		const contacts = model.data.contacts;
		return document.targets.flatMap((target) =>
			target.kind === 'party' ? contacts.filter((contact) => contact.id === target.id) : [],
		);
	}
</script>

{#snippet sorter(key: DocumentSortKey, label: string, display = 'inline-flex')}
	{@const active = model.preferences.sort.key === key}
	<button
		type="button"
		class="hover:text-foreground items-center gap-1 rounded px-1 py-0.5 max-md:min-h-11 max-md:min-w-11 @max-[24rem]:shrink-0 {active
			? 'text-foreground'
			: ''} {display}"
		aria-pressed={active}
		aria-label={workspace.t('ui.ws.documents.sort_by', { column: workspace.t(label) })}
		onclick={() => model.preferences.setSort(key)}
	>
		{workspace.t(label)}
		{#if active}{#if model.preferences.sort.dir === 'asc'}<ArrowUp class="size-3 shrink-0" />{:else}<ArrowDown
					class="size-3 shrink-0"
				/>{/if}{/if}
	</button>
{/snippet}
{#if model.browser.files.length === 0}
	<EmptyState
		icon={FileText}
		title={workspace.t('ui.ws.documents.empty_title')}
		description={canWrite ? workspace.t('ui.ws.documents.empty_text') : undefined}
	/>
{:else}
	<ListBar {list} class="mb-2" />
	<!-- The preview only takes its column while a file is marked; the list adapts to its own width, not the window's. -->
	<div class="grid items-start gap-4 {marked ? 'xl:grid-cols-[minmax(0,1fr)_18rem]' : ''}">
		<div class="@container {model.preferences.view === 'table' ? 'rounded-xl border' : ''}">
			<div
				class="text-muted-foreground text-xs font-medium {model.preferences.view === 'table'
					? `grid ${columns} gap-3 border-b py-1.5 ps-9 pe-3 @max-[24rem]:flex @max-[24rem]:flex-wrap @max-[24rem]:justify-between @max-[24rem]:gap-1 @max-[24rem]:px-1.5`
					: 'mb-2 flex flex-wrap items-center gap-1'}"
				role="group"
				aria-label={workspace.t('ui.ws.documents.sorting')}
			>
				{#if model.preferences.view === 'table'}
					<span class="flex min-w-0 items-center gap-2 @max-[24rem]:contents">
						{@render sorter('name', 'ui.ws.contacts.name')}
						<!-- Without its own column the date sits under the name, and its sorter beside the name's. -->
						{@render sorter('createdAt', 'ui.ws.documents.uploaded_at', 'inline-flex @3xl:hidden')}
					</span>
					<span class="hidden self-center @xl:block">{workspace.t('ui.ws.documents.linked_to')}</span>
					{@render sorter('size', 'ui.ws.documents.size')}
					{@render sorter('createdAt', 'ui.ws.documents.uploaded_at', 'hidden @3xl:inline-flex')}
				{:else}
					{@render sorter('name', 'ui.ws.contacts.name')}
					{@render sorter('size', 'ui.ws.documents.size')}
					{@render sorter('createdAt', 'ui.ws.documents.uploaded_at')}
				{/if}
			</div>
			<SelectableList {list}>
				{#snippet row(document: StoredDocument)}
					{#if model.preferences.view === 'cards'}
						<span class="flex flex-col">
							<DocumentPicture {document} {model} class="aspect-[4/3] border-b" />
							<span class="space-y-0.5 p-2">
								<span class="block truncate text-sm font-medium">{document.name}</span>
								<span class="text-muted-foreground block text-xs">
									{formatBytes(document.size, (value) => workspace.i18n.number(value))} · {workspace.i18n.date(
										document.createdAt,
									)}
								</span>
							</span>
						</span>
					{:else}
						<span class="grid {columns} items-center gap-3 py-2.5 ps-2 pe-3 text-sm">
							<span class="flex min-w-0 items-center gap-2 font-medium">
								{#if document.mimeType.startsWith('image/')}<FileImage
										class="text-muted-foreground size-4 shrink-0"
									/>{:else}<FileText class="text-muted-foreground size-4 shrink-0" />{/if}
								<span class="min-w-0">
									<span class="block truncate">{document.name}</span>
									{#if model.browser.excerptOf(document)}<span
											class="text-muted-foreground block truncate text-xs font-normal"
										>
											{model.browser.excerptOf(document)}
										</span>{/if}
									<span class="text-muted-foreground block text-xs font-normal @3xl:hidden">
										{workspace.i18n.date(document.createdAt)}
									</span>
								</span>
								{#if model.offline.kept(document, model.data)}<CloudCheck
										class="text-muted-foreground size-3.5 shrink-0"
										aria-label={workspace.t('ui.ws.documents.offline_kept')}
									/>{/if}
								{#if document.locked}<span
										class="text-muted-foreground inline-flex shrink-0 items-center gap-1 text-xs font-normal"
										title={workspace.t('ui.ws.documents.archived_hint')}
									>
										<Lock class="size-3" aria-hidden="true" />{workspace.t('ui.ws.documents.archived')}
									</span>{/if}
							</span>
							<span class="hidden min-w-0 flex-wrap gap-1 @xl:flex">
								{#each linkedContacts(document) as contact (contact.id)}<span
										class="bg-muted truncate rounded-full px-2 py-0.5 text-xs"
									>
										{contact.name}
									</span>{/each}
							</span>
							<span class="text-muted-foreground">
								{formatBytes(document.size, (value) => workspace.i18n.number(value))}
							</span>
							<span class="text-muted-foreground hidden @3xl:block">
								{workspace.i18n.date(document.createdAt)}
							</span>
						</span>
					{/if}
				{/snippet}
			</SelectableList>
		</div>
		{#if marked}
			<div class="hidden xl:sticky xl:top-4 xl:block">
				<DocumentPane document={marked} {model} open={showPreview} />
			</div>
		{/if}
	</div>
{/if}
