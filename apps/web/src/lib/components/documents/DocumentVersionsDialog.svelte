<script lang="ts">
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import FileButton from '#lib/components/common/FileButton.svelte';
	import type { DocumentVersion } from '#lib/data/document-files';
	import type { StoredDocument } from '@clinks/domain/documents';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** A file's versions: upload a new one or go back to an earlier one. */
	let { canWrite }: { canWrite: boolean } = $props();
	const workspace = useWorkspace();
	let document = $state<StoredDocument | null>(null);
	let versions = $state<DocumentVersion[]>([]);

	export async function show(doc: StoredDocument) {
		const list = await workspace.run(() => workspace.documentFiles.versions(doc));
		if (!list) return;
		versions = list;
		document = doc;
	}

	/** Carries the change out and lists the versions again. */
	async function change(doc: StoredDocument, step: () => Promise<unknown>) {
		const done = await workspace.run(async () => {
			await step();
			return true;
		});
		if (done) await show(doc);
	}
</script>

<Dialog.Root open={document !== null} onOpenChange={(open) => !open && (document = null)}>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')}>
		{#if document}{@const doc = document}
			<Dialog.Header>
				<Dialog.Title>{workspace.t('ui.ws.documents.versions')}</Dialog.Title><Dialog.Description>
					{doc.name}
				</Dialog.Description>
			</Dialog.Header>
			<ul>
				{#each versions as version (version.id)}<li class="flex items-center justify-between gap-3 py-2">
						{workspace.i18n.dateTime(version.createdAt)}
						{#if canWrite && version.id !== versions[0]?.id}<Button
								variant="outline"
								onclick={() => change(doc, () => workspace.documentFiles.restore(doc, version.id))}
							>
								{workspace.t('ui.ws.documents.restore_version')}
							</Button>{/if}
					</li>{/each}
			</ul>
			{#if canWrite && !doc.locked}<FileButton
					label={workspace.t('ui.ws.documents.upload_version')}
					onpick={(files) => {
						const file = files[0];
						if (file) void change(doc, () => workspace.documentFiles.replace(doc, file));
					}}
				/>{/if}
		{/if}
	</Dialog.Content>
</Dialog.Root>
