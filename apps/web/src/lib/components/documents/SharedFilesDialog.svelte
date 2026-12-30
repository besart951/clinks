<script lang="ts">
	import FileText from '@lucide/svelte/icons/file-text';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import Choice from '#lib/components/common/Choice.svelte';
	import type { FolderId } from '@clinks/domain/ids';
	import type { DocumentsModel } from '#lib/features/documents/documents.svelte';
	import { formatBytes } from '#lib/features/documents/size';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** «In CLinks speichern»: files another app shared into CLinks go into the folder chosen here. */
	let { files = $bindable(), model }: { files: File[]; model: Pick<DocumentsModel, 'browser' | 'upload'> } = $props();
	const workspace = useWorkspace();
	let folder = $state<string>('root');
	let visibleHeight = $state(0);
	let listHeight = $state(0);
	const targets = $derived(model.browser.folderChoices());

	async function save() {
		const target = folder === 'root' ? null : (folder as FolderId);
		const chosen = files;
		files = [];
		model.browser.open(target);
		await model.upload(chosen);
	}
</script>

<Dialog.Root open={files.length > 0} onOpenChange={(open) => !open && (files = [])}>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>{workspace.t('ui.ws.documents.shared_title')}</Dialog.Title>
			<Dialog.Description>
				{files.length === 1
					? workspace.t('ui.ws.documents.shared_text_one')
					: workspace.t('ui.ws.documents.shared_text', { count: files.length })}
			</Dialog.Description>
		</Dialog.Header>
		<!-- Only a list that overflows needs keyboard focus for scrolling. -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div
			role="region"
			aria-label={workspace.t('ui.ws.documents.file_list')}
			bind:clientHeight={visibleHeight}
			tabindex={listHeight > visibleHeight ? 0 : undefined}
			class="-m-1 max-h-[min(16rem,36dvh)] overflow-y-auto rounded-md px-1"
		>
			<ul bind:offsetHeight={listHeight} class="divide-y py-1 text-sm">
				{#each files as file, index (index)}
					<li class="flex items-start gap-2 py-2 first:pt-0 last:pb-0">
						<FileText aria-hidden="true" class="text-muted-foreground mt-0.5 size-4 shrink-0" />
						<span class="min-w-0 flex-1 wrap-anywhere">{file.name}</span>
						<span class="text-muted-foreground shrink-0 text-xs leading-5 whitespace-nowrap tabular-nums">
							{formatBytes(file.size, (value) => workspace.i18n.number(value))}
						</span>
					</li>
				{/each}
			</ul>
		</div>
		<label class="grid gap-1.5 text-sm">
			<span class="font-medium">{workspace.t('ui.ws.documents.shared_folder')}</span>
			<Choice
				field={{ id: 'shared-folder' }}
				bind:value={folder}
				options={targets.map((target) => ({ value: target.id ?? 'root', label: target.label }))}
			/>
		</label>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (files = [])}>{workspace.t('ui.ws.cancel')}</Button>
			<Button onclick={save}>{workspace.t('ui.ws.documents.shared_save')}</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
