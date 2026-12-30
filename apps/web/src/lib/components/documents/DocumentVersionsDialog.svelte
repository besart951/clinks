<script lang="ts">
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import { formatBytes } from '#lib/features/documents/size';
	import FileButton from '#lib/components/common/FileButton.svelte';
	import type { Transfer } from '#lib/data/documents/transfer';
	import type { CommittedVersion, DocumentVersion } from '#lib/data/documents/files';
	import type { StoredDocument } from '@clinks/domain/documents';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** A file's versions: upload a new one or go back to an earlier one. */
	let {
		canWrite,
		oncommit,
	}: {
		canWrite: boolean;
		oncommit: (doc: StoredDocument, next: CommittedVersion, previous: readonly DocumentVersion[]) => Promise<void>;
	} = $props();
	const workspace = useWorkspace();
	const history = workspace.documentFiles.history;
	let document = $state<StoredDocument | null>(null);
	let transfer = $state<Transfer | null>(null);
	let versions = $state<DocumentVersion[]>([]);

	export async function show(doc: StoredDocument) {
		if (!history) return;
		const list = await workspace.run(() => history.list(doc));
		if (!list) return;
		versions = list;
		document = doc;
	}

	/** Carries the change out and lists the versions again. */
	async function change(doc: StoredDocument, step: () => Promise<CommittedVersion>) {
		const previous = versions;
		transfer = { stage: 'confirm' };
		const list = await workspace.run(async () => {
			const next = await step();
			await oncommit(doc, next, previous);
			return document === doc && history ? history.list(doc) : null;
		});
		// A late response must not reopen a dismissed dialog or replace another document's history.
		if (list && document === doc) versions = list;
		transfer = null;
	}
</script>

<Dialog.Root open={document !== null} onOpenChange={(open) => !open && (document = null)}>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')}>
		{#if document && history}{@const doc = document}
			<Dialog.Header>
				<Dialog.Title>{workspace.t('ui.ws.documents.versions')}</Dialog.Title><Dialog.Description class="wrap-anywhere">
					{doc.name}
				</Dialog.Description>
			</Dialog.Header>
			<ul class="max-h-[42dvh] divide-y overflow-y-auto">
				{#each versions as version, index (version.id)}<li
						class="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
					>
						<div>
							<p class="font-medium">
								{workspace.t('ui.ws.documents.version_no', { number: versions.length - index })}{#if index === 0}
									· {workspace.t('ui.ws.documents.version_active')}{/if}
							</p>
							<p class="text-xs text-muted-foreground">
								{workspace.i18n.dateTime(version.createdAt)} · {formatBytes(version.size, (n) =>
									workspace.i18n.number(n),
								)}
							</p>
						</div>
						{#if canWrite && !doc.locked && index !== 0}<Button
								variant="outline"
								disabled={!!transfer}
								onclick={() => change(doc, () => history.restore(doc, version))}
							>
								{workspace.t('ui.ws.documents.restore_version')}
							</Button>{/if}
					</li>{/each}
			</ul>
			{#if transfer && transfer.stage !== 'error'}
				<p role="status">{workspace.t(`ui.ws.documents.transfer_${transfer.stage}`)}</p>
				<progress aria-label={doc.name} value={transfer.percent} max="100" class="w-full accent-primary"></progress>
			{/if}
			{#if canWrite && !doc.locked}<FileButton
					disabled={!!transfer}
					label={workspace.t('ui.ws.documents.upload_version')}
					onpick={(files) => {
						const file = files[0];
						if (file) {
							void change(doc, () => history.replace(doc, file, (state) => (transfer = state)));
						}
					}}
				/>{/if}
		{/if}
	</Dialog.Content>
</Dialog.Root>
