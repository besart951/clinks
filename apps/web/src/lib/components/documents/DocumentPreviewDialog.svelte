<script lang="ts">
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import { formatBytes } from '#lib/features/collaboration/attachments.svelte';
	import PdfPreview from './PdfPreview.svelte';
	import type { DocumentPreview } from '#lib/data/document-files';
	import { useWorkspace } from '#lib/workspace.svelte';

	import type { StoredDocument } from '@clinks/domain/documents';
	let {
		current,
		versions,
		remove,
	}: {
		current?: (id: StoredDocument['id']) => StoredDocument | undefined;
		versions?: (document: StoredDocument) => void;
		remove?: (document: StoredDocument) => void;
	} = $props();
	let pending = $state<Promise<DocumentPreview | null> | null>(null);
	const workspace = useWorkspace();

	export async function show(load: () => Promise<DocumentPreview | null>) {
		const request = workspace.run(load);
		pending = request;
		const result = await request;
		if (!result && pending === request) pending = null;
	}
</script>

<Dialog.Root open={pending !== null} onOpenChange={(open) => !open && (pending = null)}>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="sm:max-w-3xl">
		{#await pending}
			<Dialog.Header>
				<Dialog.Title>{workspace.t('ui.ws.documents.preview')}</Dialog.Title>
				<Dialog.Description>{workspace.t('ui.loading')}</Dialog.Description>
			</Dialog.Header>
		{:then preview}
			{#if preview}
				{@const source = current ? current(preview.id) : preview.source}
				<Dialog.Header>
					<Dialog.Title class="wrap-anywhere">{preview.name}</Dialog.Title><Dialog.Description>
						{formatBytes(preview.size, (value) => workspace.i18n.number(value))} · {workspace.i18n.dateTime(
							preview.createdAt,
						)}
					</Dialog.Description>
				</Dialog.Header>
				<div class="bg-muted/40 max-h-[70vh] overflow-auto rounded-lg border">
					{#if preview.mimeType.startsWith('image/')}
						<img src={preview.dataUrl} alt={preview.name} class="mx-auto max-h-[68vh]" />
					{:else if preview.mimeType === 'application/pdf'}
						{#key preview.file}<PdfPreview load={async () => preview.file} />{/key}
					{:else if preview.mimeType.startsWith('text/')}
						<pre class="p-4 text-sm whitespace-pre-wrap">{preview.text}</pre>
					{:else}
						<p class="text-muted-foreground p-8 text-center text-sm">{workspace.t('ui.ws.documents.no_preview')}</p>
					{/if}
				</div>
				<Dialog.Footer class="flex-wrap">
					{#if remove && source && !source.locked}
						<Button
							variant="ghost"
							class="text-destructive"
							onclick={() => {
								pending = null;
								remove?.(source);
							}}
						>
							{workspace.t('ui.ws.delete')}
						</Button>
					{/if}
					{#if versions && source?.dataUrl.startsWith('version:')}
						<Button
							variant="outline"
							onclick={() => {
								pending = null;
								versions?.(source);
							}}
						>
							{workspace.t('ui.ws.documents.versions')}
						</Button>
					{/if}
					<Button onclick={() => workspace.platform.files.save(preview.file, preview.name)}>
						{workspace.t('ui.ws.documents.download')}
					</Button>
				</Dialog.Footer>
			{/if}
		{/await}
	</Dialog.Content>
</Dialog.Root>
