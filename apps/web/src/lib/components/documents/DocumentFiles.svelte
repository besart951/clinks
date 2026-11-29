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
	import { contactName } from '#lib/data/workspace-api';
	import { formatBytes } from '#lib/features/collaboration/attachments.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { StoredDocument } from '@clinks/domain/types';
	import type { DocumentsModel } from '#lib/features/documents/documents.svelte';
	import type { documentList } from '#lib/features/documents/document-list.svelte';
	let {
		model,
		list,
		showPreview,
	}: { model: DocumentsModel; list: ReturnType<typeof documentList>; showPreview: (doc: StoredDocument) => void } =
		$props();
	const workspace = useWorkspace();
	const canWrite = $derived(workspace.session.can('documents.write'));
	/** The one marked file, shown beside the list on wide screens. */
	const marked = $derived(list.many ? null : (list.selected[0] ?? null));
	function linkedContacts(document: StoredDocument) {
		const contacts = model.resource.data?.contacts ?? [];
		return document.targets.flatMap((target) =>
			target.kind === 'contact' ? contacts.filter((contact) => contact.id === target.id) : [],
		);
	}
</script>

{#snippet sorter(key: DocumentSortKey, label: string, className = '')}
	{@const active = model.sort.key === key}
	<button
		type="button"
		class="hover:text-foreground inline-flex items-center gap-1 rounded px-1 py-0.5 {active
			? 'text-foreground'
			: ''} {className}"
		aria-pressed={active}
		aria-label={workspace.t('ui.ws.documents.sort_by', { column: workspace.t(label) })}
		onclick={() => model.setSort(key)}
	>
		{workspace.t(label)}
		{#if active}{#if model.sort.dir === 'asc'}<ArrowUp class="size-3" />{:else}<ArrowDown class="size-3" />{/if}{/if}
	</button>
{/snippet}
{#if model.files.length === 0}
	<EmptyState
		icon={FileText}
		title={workspace.t('ui.ws.documents.empty_title')}
		description={canWrite ? workspace.t('ui.ws.documents.empty_text') : undefined}
	/>
{:else}
	<ListBar {list} class="mb-2" />
	<div class="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_18rem]">
		<div class={model.view === 'table' ? 'rounded-xl border' : ''}>
			<div
				class="text-muted-foreground text-xs font-medium {model.view === 'table'
					? 'grid grid-cols-[minmax(0,1fr)_6rem] gap-3 border-b py-1.5 ps-9 pe-3 md:grid-cols-[minmax(0,1fr)_12rem_6rem] lg:grid-cols-[minmax(0,1fr)_12rem_6rem_7rem]'
					: 'mb-2 flex flex-wrap items-center gap-1'}"
				role="group"
				aria-label={workspace.t('ui.ws.documents.sorting')}
			>
				{@render sorter('name', 'ui.ws.contacts.name')}
				{#if model.view === 'table'}<span class="hidden self-center md:block">
						{workspace.t('ui.ws.documents.linked_to')}
					</span>{/if}
				{@render sorter('size', 'ui.ws.documents.size')}
				{@render sorter(
					'createdAt',
					'ui.ws.documents.uploaded_at',
					model.view === 'table' ? 'hidden lg:inline-flex' : '',
				)}
			</div>
			<SelectableList {list}>
				{#snippet row(document: StoredDocument)}
					{#if model.view === 'cards'}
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
						<span
							class="grid grid-cols-[minmax(0,1fr)_6rem] items-center gap-3 py-2.5 ps-2 pe-3 text-sm md:grid-cols-[minmax(0,1fr)_12rem_6rem] lg:grid-cols-[minmax(0,1fr)_12rem_6rem_7rem]"
						>
							<span class="flex min-w-0 items-center gap-2 font-medium">
								{#if document.mimeType.startsWith('image/')}<FileImage
										class="text-muted-foreground size-4 shrink-0"
									/>{:else}<FileText class="text-muted-foreground size-4 shrink-0" />{/if}
								<span class="min-w-0">
									<span class="block truncate">{document.name}</span>
									{#if model.excerptOf(document)}<span class="text-muted-foreground block truncate text-xs font-normal">
											{model.excerptOf(document)}
										</span>{/if}
								</span>
								{#if model.kept(document)}<CloudCheck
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
							<span class="hidden min-w-0 flex-wrap gap-1 md:flex">
								{#each linkedContacts(document) as contact (contact.id)}<span
										class="bg-muted truncate rounded-full px-2 py-0.5 text-xs"
									>
										{contactName(contact)}
									</span>{/each}
							</span>
							<span class="text-muted-foreground">
								{formatBytes(document.size, (value) => workspace.i18n.number(value))}
							</span>
							<span class="text-muted-foreground hidden lg:block">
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
