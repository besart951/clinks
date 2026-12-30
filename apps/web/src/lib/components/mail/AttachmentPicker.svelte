<script lang="ts">
	import Paperclip from '@lucide/svelte/icons/paperclip';
	import X from '@lucide/svelte/icons/x';
	import SearchPicker from '../common/SearchPicker.svelte';
	import type { StoredDocument } from '@clinks/domain/documents';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Documents attached to a mail, chosen from Dokumente; the server reads them when the mail goes out. */
	let {
		attached,
		onattach,
		ondetach,
	}: {
		attached: StoredDocument[];
		onattach: (document: StoredDocument) => void;
		ondetach: (document: StoredDocument) => void;
	} = $props();

	const workspace = useWorkspace();
	const maxAttachments = 5;

	let documents = $state.raw<StoredDocument[]>([]);

	async function load() {
		if (documents.length === 0)
			documents = (await workspace.api.documents.list()).sort((left, right) =>
				left.name.localeCompare(right.name, 'de'),
			);
	}
</script>

<div class="flex flex-wrap items-center gap-1.5">
	{#each attached as document (document.id)}
		<span class="bg-muted inline-flex min-w-0 max-w-full items-center gap-1 rounded-full py-0.5 pr-1 pl-2 text-xs">
			<Paperclip class="size-3 shrink-0" /><span class="truncate">{document.name}</span>
			<button
				type="button"
				class="hover:bg-background focus-visible:ring-ring grid size-7 shrink-0 place-items-center rounded-full focus-visible:ring-2"
				onclick={() => ondetach(document)}
				aria-label={workspace.t('ui.ws.mail.attach_remove', { name: document.name })}
			>
				<X class="size-3" />
			</button>
		</span>
	{/each}
	{#if attached.length < maxAttachments}
		<SearchPicker
			value=""
			field={{ class: 'w-auto', size: 'sm', placeholder: workspace.t('ui.ws.mail.attach') }}
			source={{
				searchLabel: workspace.t('ui.ws.mail.attach_search'),
				options: documents
					.filter((doc) => !attached.some((item) => item.id === doc.id))
					.map((doc) => ({ value: doc.id, label: doc.name })),
				onopen: load,
			}}
			onchange={(id) => {
				const doc = documents.find((item) => item.id === id);
				if (doc) onattach(doc);
			}}
		/>
	{/if}
</div>
