<script lang="ts">
	import { onMount } from 'svelte';
	import Paperclip from '@lucide/svelte/icons/paperclip';
	import FileText from '@lucide/svelte/icons/file-text';
	import Unlink from '@lucide/svelte/icons/unlink';
	import { Button } from '@clinks/ui/components/ui/button';
	import { AttachmentsModel } from '#lib/features/collaboration/attachments.svelte';
	import { formatBytes } from '#lib/features/documents/size';
	import type { AttachmentTarget } from '@clinks/domain/documents';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** `model`: the page's own, when it needs the count (e.g. to keep an empty section closed). */
	let { target, model: shared }: { target: AttachmentTarget; model?: AttachmentsModel } = $props();
	const workspace = useWorkspace();
	// svelte-ignore state_referenced_locally
	const model = shared ?? new AttachmentsModel(workspace, target);
	let picker = $state<HTMLInputElement>();

	/** Opens the file picker: the «+» of a section adds documents this way. */
	export function pick() {
		picker?.click();
	}
	const canWrite = $derived(workspace.session.can('documents.write'));
	let dragging = $state(false);
	const documents = $derived(model.resource.data ?? []);

	onMount(() => model.resource.connect());

	function drop(event: DragEvent) {
		event.preventDefault();
		dragging = false;
		if (canWrite) void model.upload(event.dataTransfer?.files ?? null);
	}
</script>

<section class="space-y-3" aria-label={workspace.t('ui.ws.documents.attachments')}>
	{#if documents.length > 0}<ul class="divide-y rounded-lg border">
			{#each documents as document (document.id)}
				<li class="flex items-center gap-3 px-3 py-2 text-sm">
					<FileText class="text-muted-foreground size-4 shrink-0" />
					<button
						type="button"
						class="min-w-0 flex-1 truncate text-left font-medium hover:underline"
						onclick={() => workspace.run(() => workspace.documentFiles.save(document))}
					>
						{document.name}
					</button>
					<span class="text-muted-foreground shrink-0 text-xs">
						{formatBytes(document.size, (value) => workspace.i18n.number(value))}
					</span>
					{#if canWrite && !document.locked}
						<Button
							variant="ghost"
							size="icon-xs"
							onclick={() => model.detach(document)}
							aria-label={workspace.t('ui.ws.documents.detach', { name: document.name })}
						>
							<Unlink class="size-3.5" />
						</Button>
					{/if}
				</li>
			{/each}
		</ul>{:else if !canWrite}
		<p class="text-muted-foreground px-1 text-sm">{workspace.t('ui.ws.documents.no_attachments')}</p>
	{/if}
	{#if canWrite}
		<label
			class="text-muted-foreground hover:bg-muted flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-2 text-center text-sm {dragging
				? 'border-foreground bg-muted'
				: ''}"
			ondragover={(event) => {
				event.preventDefault();
				dragging = true;
			}}
			ondragleave={() => (dragging = false)}
			ondrop={drop}
		>
			<Paperclip class="size-4" />
			{model.uploading ? workspace.t('ui.loading') : workspace.t('ui.ws.documents.drop_hint')}
			<input
				bind:this={picker}
				type="file"
				multiple
				class="sr-only"
				onchange={(event) => model.upload(event.currentTarget.files)}
			/>
		</label>
	{/if}
</section>
